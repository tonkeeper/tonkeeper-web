import type { PerpsExecutionDelegate, PerpsSignedStep } from '@tonkeeper/chainkit';

import { orderRefs as signedOrderRefs } from './perpsClientOrderIndices';
import { perpsExclusive } from './perpsExclusive';
import { PerpsExecutionRelay } from './perpsExecutionRelay';
import type { PerpsStepState } from './perpsExecutionRelay';
import type { PerpsPendingSignedStep, PerpsPendingTradingAction } from './perpsPendingModels';
import { LighterConstants, nowUnixMs } from './perpsPlannerRules';
import type { PerpsSubmitLane } from './perpsSubmitLane';
import { PerpsTradingError } from './perpsTradingError';
import { toPerpsTradingError } from './perpsTradingErrorMapper';
import type { PerpsPendingOrderRef } from './perpsTradingModels';
import type { PerpsReconcileDeps } from './perpsTradingReconcile';
import { perpsOrdersKnown } from './perpsTradingReads';

/** The Lighter account and API key this wallet trades with. */
export interface PerpsAccountSession {
    readonly accountIndex: bigint;
    readonly apiKeyIndex: number;
}

/** `submitUnknown` means the order may be on the venue: reconcile it, never send it again. */
export type PerpsSubmitResult =
    | { readonly kind: 'submitted'; readonly pending: PerpsPendingTradingAction }
    | { readonly kind: 'submitUnknown'; readonly pending: PerpsPendingTradingAction }
    | {
          readonly kind: 'failed';
          readonly error: PerpsTradingError;
          /** The leverage change before the refused order went through: the market keeps the new leverage. */
          readonly leverageChanged?: boolean;
          /** A step was signed and sent before the venue refused it. */
          readonly signed?: boolean;
      };

/** What the user confirmed; `submit` plans it again right before signing. */
export interface PerpsPreparedAction {
    readonly operationId: string;
    readonly walletId: string;
    readonly marketId: number;
}

export interface PerpsSubmission {
    readonly pending: PerpsPendingTradingAction;
    /** Operations to journal with the entry order, once that order is signed. */
    readonly followUps?: readonly PerpsPendingTradingAction[];
    readonly execute: (execution: PerpsExecutionDelegate) => Promise<void>;
}

/**
 * Lighter keeps the integrator fee schedule behind an account-level approval,
 * sent before the first order that uses a changed or expiring schedule.
 */
export interface PerpsIntegratorApprovals<Approval = unknown> {
    /**
     * Unset when the approval this device recorded still holds. Without
     * `mayAskForSeed` an approval that needs signing is refused as
     * `activationCanceled` instead of opening the password prompt. With
     * `openSeed`, a seed the caller has open, no prompt is needed.
     */
    prepare(
        session: PerpsAccountSession,
        mayAskForSeed: boolean,
        openSeed?: string[]
    ): Promise<Approval | undefined>;
    submit(approval: Approval, session: PerpsAccountSession, lane: PerpsSubmitLane): Promise<void>;
    /** The venue refused the recorded approval: the next `prepare` signs a new one. */
    forget(): void | Promise<void>;
}

export interface PerpsSubmitDeps extends PerpsReconcileDeps {
    /** Unset until the wallet has an active account and its trading key. */
    readonly session: () => Promise<PerpsAccountSession | undefined>;
    readonly lane: (session: PerpsAccountSession) => PerpsSubmitLane;
    /**
     * Recovers every unfinished operation except `excludingOperationId`, inside
     * the lane, and answers with the markets one of them still holds.
     */
    readonly recover: (
        excludingOperationId: string | undefined,
        lane: PerpsSubmitLane
    ) => Promise<Set<number>>;
    readonly integrator?: PerpsIntegratorApprovals;
    /** Moves the account to the tier that pays the integrator fee; waits only briefly. */
    readonly accountTier?: (session: PerpsAccountSession) => Promise<void>;
    readonly onJournaled?: () => void;
}

const failed = (
    error: PerpsTradingError,
    leverageChanged = false,
    signed = false
): PerpsSubmitResult => ({
    kind: 'failed',
    error,
    ...(leverageChanged ? { leverageChanged } : {}),
    ...(signed ? { signed } : {})
});

export const journalStep = (
    signed: PerpsSignedStep,
    state: PerpsStepState
): PerpsPendingSignedStep => ({
    stepId: signed.stepId,
    attemptId: signed.attemptId,
    nonce: signed.nonce,
    transactionExpiryUnixMs: Number(signed.transactionExpiryUnixMs),
    txType: signed.txType,
    txInfo: signed.txInfo,
    txHash: signed.txHash,
    state
});

/** Leverage is an idempotent setting; accepted orders and margin moves must not be repeated. */
const onlyLeverageLanded = (steps: readonly PerpsPendingSignedStep[]): boolean =>
    steps.every(
        step => step.state !== 'accepted' || step.txType === LighterConstants.TxTypeL2UpdateLeverage
    );

const leverageLanded = (steps: readonly PerpsPendingSignedStep[]): boolean =>
    steps.some(
        step => step.state === 'accepted' && step.txType === LighterConstants.TxTypeL2UpdateLeverage
    );

const sameRef = (a: PerpsPendingOrderRef, b: PerpsPendingOrderRef) =>
    a.role === b.role && a.clientOrderIndex === b.clientOrderIndex;

/** A failure after which the venue may still hold or receive the order. */
const leavesOutcomeOpen = (error: PerpsTradingError): boolean =>
    error.kind === 'offline' ||
    error.kind === 'timeout' ||
    error.kind === 'serverUnavailable' ||
    error.kind === 'unknown';

const submitInLane = async (
    deps: PerpsSubmitDeps,
    session: PerpsAccountSession,
    lane: PerpsSubmitLane,
    build: (session: PerpsAccountSession) => Promise<PerpsSubmission>,
    mayAskForSeed: boolean
): Promise<PerpsSubmitResult> => {
    const nonceWarmed = lane.warmNonce();
    let submission: PerpsSubmission;
    try {
        submission = await build(session);
    } catch (e) {
        return failed(await toPerpsTradingError(e));
    }

    let pending: PerpsPendingTradingAction;
    try {
        const saved = await deps.journal.savePendingIfAbsent(submission.pending);
        if (!saved.inserted) return failed(new PerpsTradingError('operationInProgress'));
        pending = saved.pending;
        deps.onJournaled?.();
    } catch (e) {
        return failed(await toPerpsTradingError(e));
    }

    const orderRefs: PerpsPendingOrderRef[] = [];
    const signedSteps: PerpsPendingSignedStep[] = [];
    const journaled = (): PerpsPendingTradingAction => ({
        ...pending,
        ...(orderRefs.length > 0 ? { orderRefs: [...orderRefs] } : {}),
        ...(signedSteps.length > 0 ? { signedSteps: [...signedSteps] } : {})
    });
    const execution = new PerpsExecutionRelay(
        lane,
        async (signed, state) => {
            const refs = signedOrderRefs(signed);
            for (const ref of refs) {
                if (!orderRefs.some(known => sameRef(known, ref))) orderRefs.push(ref);
            }
            const step = journalStep(signed, state);
            const index = signedSteps.findIndex(known => known.stepId === step.stepId);
            if (index >= 0) signedSteps[index] = step;
            else signedSteps.push(step);
            const placesEntry = refs.some(ref => ref.role === 'parent' || ref.role === 'add');
            await deps.journal.appendSignedStep({
                operationId: pending.operationId,
                step,
                refs,
                followUps: placesEntry ? submission.followUps : []
            });
        },
        nowUnixMs,
        async () => {
            const { integrator } = deps;
            if (!integrator)
                throw new PerpsTradingError('serverRejected', 'integrator not approved');
            await integrator.forget();
            const approval = await integrator.prepare(session, mayAskForSeed);
            if (approval === undefined) return false;
            await integrator.submit(approval, session, lane);
            return true;
        },
        async signed => {
            const refs = signedOrderRefs(signed);
            // Leverage is a setting: a second copy changes nothing.
            if (refs.length === 0) return signed.txType !== LighterConstants.TxTypeL2UpdateLeverage;
            return perpsOrdersKnown(
                deps,
                pending.marketId,
                refs.map(ref => ref.clientOrderIndex)
            );
        }
    );
    await nonceWarmed;
    try {
        await submission.execute(execution.asDelegate());
        return { kind: 'submitted', pending: journaled() };
    } catch (e) {
        const error = await toPerpsTradingError(e);
        const removePending = () =>
            deps.journal
                .removePending(pending.operationId, true)
                .then(() => true)
                .catch(() => false);
        if (execution.integratorNotApproved) await deps.integrator?.forget();
        if (execution.sendRefused && onlyLeverageLanded(signedSteps) && (await removePending())) {
            return failed(error, leverageLanded(signedSteps), signedSteps.length > 0);
        }
        if (leavesOutcomeOpen(error) || signedSteps.length > 0 || orderRefs.length > 0) {
            return { kind: 'submitUnknown', pending: journaled() };
        }
        await deps.journal.removePending(pending.operationId).catch(() => undefined);
        return failed(error);
    }
};

const submitPass = async (
    deps: PerpsSubmitDeps,
    prepared: PerpsPreparedAction,
    session: PerpsAccountSession,
    lane: PerpsSubmitLane,
    build: (session: PerpsAccountSession) => Promise<PerpsSubmission>,
    mayAskForSeed: boolean
): Promise<PerpsSubmitResult> => {
    let approval: unknown;
    try {
        approval = await deps.integrator?.prepare(session, mayAskForSeed);
    } catch (e) {
        return failed(await toPerpsTradingError(e));
    }
    // A plan is validated against the read it was built from, so planning runs in
    // the same lane as the signing it feeds: two operations that both plan before
    // either one sends would each build on the state before the other's orders.
    try {
        return await lane.run(async () => {
            // Only an unfinished operation that could still place an order on this
            // market can interfere with this one.
            const held = await deps.recover(prepared.operationId, lane);
            if (held.has(prepared.marketId)) {
                return failed(new PerpsTradingError('operationInProgress'));
            }
            if (approval !== undefined && deps.integrator) {
                await deps.integrator.submit(approval, session, lane);
            }
            return submitInLane(deps, session, lane, build, mayAskForSeed);
        });
    } catch (e) {
        return failed(await toPerpsTradingError(e));
    }
};

/** The lock every send and every recovery of one wallet's journal runs under, across tabs. */
export const perpsTradeLockName = (walletId: string): string => `trade:${walletId}`;

/**
 * Signs and sends one confirmed operation. It is journalled before its first
 * signature. An approval the venue no longer holds is signed again and the
 * refused step is signed and sent again with the same client order index, in
 * the same operation. The whole submit holds the wallet's trade lock, so a
 * second tab cannot recover or close the operation underneath it. A submit
 * nobody is watching, such as a background renewal, passes
 * `mayAskForSeed: false`: it fails rather than open the password prompt.
 */
export const submitPerpsOperation = async (
    deps: PerpsSubmitDeps,
    prepared: PerpsPreparedAction,
    build: (session: PerpsAccountSession) => Promise<PerpsSubmission>,
    { mayAskForSeed = true }: { mayAskForSeed?: boolean } = {}
): Promise<PerpsSubmitResult> => {
    if (prepared.walletId !== deps.walletId) {
        return failed(new PerpsTradingError('stalePreparedTransaction'));
    }
    return perpsExclusive(perpsTradeLockName(deps.walletId), async () => {
        let session: PerpsAccountSession | undefined;
        try {
            session = await deps.session();
        } catch (e) {
            return failed(await toPerpsTradingError(e));
        }
        if (!session) return failed(new PerpsTradingError('activationRequired'));
        await deps.accountTier?.(session).catch(() => undefined);

        const lane = deps.lane(session);
        return submitPass(deps, prepared, session, lane, build, mayAskForSeed);
    });
};
