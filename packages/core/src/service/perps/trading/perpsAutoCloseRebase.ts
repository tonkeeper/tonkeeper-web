import type { PerpsAddReview, PerpsOpenReview } from '@tonkeeper/chainkit';
import BigNumber from 'bignumber.js';

import { chainkit } from '../../../chains/chainkitLoader';
import type { PositionStateOrder } from '../../../perpsApiGenerated';
import { autoCloseFromTriggerOrders } from './perpsAutoCloseChange';
import { PerpsBackendMapping, PerpsMarketMath } from './perpsBackendMapping';
import { PerpsLimitOrderChangeSettlement } from './perpsChangeSettlement';
import { PerpsChainIntents } from './perpsChainIntents';
import type { PerpsAutoCloseChangeIntent } from './perpsChainIntents';
import { canStillLand, triggerOrderRefs } from './perpsPendingModels';
import type { PerpsPendingAutoCloseRebase, PerpsPendingTradingAction } from './perpsPendingModels';
import type { PerpsPlannedTrade } from './perpsPlannerHost';
import { initialMarginBps, nowUnixMs, tradeSide } from './perpsPlannerRules';
import { PerpsReviewDrift } from './perpsReviewDrift';
import { PerpsSignedMarketRefusal } from './perpsSignedMarketCheck';
import { INT64_MAX, PerpsScaled } from './perpsScaled';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsTradingErrorKind } from './perpsTradingError';
import { toPerpsTradingError } from './perpsTradingErrorMapper';
import type { PerpsAutoCloseTrigger, PerpsTradeSide } from './perpsTradingModels';
import { signingContext } from './perpsTradingPlans';
import type { PerpsPlanDeps } from './perpsTradingPlans';
import { loadPositionState } from './perpsTradingReads';
import type { PerpsReconcileDeps } from './perpsTradingReconcile';
import type { PerpsAccountSession, PerpsSubmitResult } from './perpsTradingSubmit';

/**
 * How long after its entry operation settles a correction waits for the venue
 * to catch up. A limit entry still resting past it fills at its own price, the
 * one its legs were priced from.
 */
export const PERPS_REBASE_SETTLE_WINDOW_MS = 2 * 60 * 1000;

/** Refusals after which the correction can never be signed, so it is dropped. */
const FINAL_REFUSALS: readonly PerpsTradingErrorKind[] = [
    'validation',
    'orderNotFound',
    'nothingToChange',
    'positionNotFound',
    'immediateLiquidationRisk'
];

export type PerpsRebaseDeps = PerpsReconcileDeps &
    PerpsPlanDeps & {
        readonly session: () => Promise<PerpsAccountSession | undefined>;
    };

/**
 * One correction per leg set as an ROI, journalled with the entry order: once
 * the entry fills, the leg is moved so that it keeps that ROI on the actual
 * average entry rather than on the price the review assumed.
 */
const followUps = (args: {
    pending: PerpsPendingTradingAction;
    planned: PerpsPlannedTrade;
    takeProfitROIPercent?: number;
    stopLossROIPercent?: number;
    leverage?: number;
}): PerpsPendingTradingAction[] => {
    const { pending, planned, leverage } = args;
    const { intent } = planned;
    const { review } = planned.plan;
    if (intent.kind !== 'Open' && intent.kind !== 'Add') return [];
    const sdk = chainkit();
    const entryReview = intent.kind === 'Open' ? sdk.PerpsOpenReview : sdk.PerpsAddReview;
    if (!(review instanceof entryReview)) return [];
    const reviewed: PerpsOpenReview | PerpsAddReview = review;
    if (leverage === undefined || !Number.isFinite(leverage) || !(leverage > 0)) return [];
    const positionBaseBefore =
        pending.payload.kind === 'sizeChange' ? pending.payload.change.baseSizeBefore : undefined;
    const decimals = planned.context.rules.scale.priceDecimals;
    const legs = [
        {
            role: 'stopLoss' as const,
            leg: intent.autoClose?.stopLoss,
            roi: args.stopLossROIPercent,
            trigger: reviewed.stopLossTrigger
        },
        {
            role: 'takeProfit' as const,
            leg: intent.autoClose?.takeProfit,
            roi: args.takeProfitROIPercent,
            trigger: reviewed.takeProfitTrigger
        }
    ];
    return legs.flatMap(({ role, leg, roi, trigger }): PerpsPendingTradingAction[] => {
        if (!leg || roi === undefined || !Number.isFinite(roi)) return [];
        if (trigger === null || trigger === undefined) return [];
        return [
            {
                operationId: `${pending.operationId}/rebase/${role}`,
                createdAtMillis: pending.createdAtMillis,
                walletId: pending.walletId,
                marketId: pending.marketId,
                side: pending.side,
                payload: {
                    kind: 'autoCloseRebase',
                    rebase: {
                        parentOperationId: pending.operationId,
                        parentClientOrderIndex: intent.clientOrderIndex,
                        originalTriggerPrice: PerpsScaled.double(trigger, decimals),
                        roiPercent: roi,
                        leverage,
                        positionBaseBefore
                    }
                },
                expiresAtMillis: pending.expiresAtMillis,
                orderRefs: [{ role, clientOrderIndex: leg.clientOrderIndex }]
            }
        ];
    });
};

/** A working partial fill can still change its average entry, so it keeps its initial legs until it ends. */
const finalFilledBase = (orders: readonly PositionStateOrder[]): number | undefined => {
    const latest = orders[0];
    if (
        !latest ||
        !(
            latest.status.toLowerCase() === 'filled' ||
            PerpsBackendMapping.isStateOrderCanceled(latest)
        )
    ) {
        return undefined;
    }
    const filled = PerpsMarketMath.optionalDouble(latest.filledBase);
    if (filled === undefined || !Number.isFinite(filled) || filled < 0) return undefined;
    return filled;
};

/** The trigger at `rebase.roiPercent` on `entryPrice`, on the market's price tick. */
const targetPrice = (args: {
    rebase: PerpsPendingAutoCloseRebase;
    side: PerpsTradeSide;
    entryPrice: number;
    priceDecimals: number;
    tick: bigint;
}): bigint => {
    const { rebase, entryPrice, priceDecimals, tick } = args;
    const invalid = () => new PerpsTradingError('validation', 'invalid TP/SL ROI');
    if (
        !Number.isFinite(entryPrice) ||
        !Number.isFinite(rebase.roiPercent) ||
        !Number.isFinite(rebase.leverage) ||
        tick <= 0n ||
        priceDecimals < 0 ||
        priceDecimals > 18 ||
        !(entryPrice > 0) ||
        !(rebase.leverage > 0)
    ) {
        throw invalid();
    }
    const direction = args.side === 'long' ? 1 : -1;
    const price = entryPrice * (1 + (direction * rebase.roiPercent) / 100 / rebase.leverage);
    if (!Number.isFinite(price) || !(price > 0)) throw invalid();
    const scaled = new BigNumber(price)
        .shiftedBy(priceDecimals)
        .div(tick.toString())
        .integerValue(BigNumber.ROUND_HALF_UP)
        .times(tick.toString());
    if (!scaled.isFinite() || !scaled.gt(0) || scaled.gt(INT64_MAX.toString())) {
        throw new PerpsTradingError('validation', 'invalid TP/SL tick');
    }
    return BigInt(scaled.toFixed(0));
};

const isFinalRefusal = (error: PerpsTradingError): boolean =>
    !(error instanceof PerpsSignedMarketRefusal) && FINAL_REFUSALS.includes(error.kind);

/** The correction would race an Auto Close change of its market that can still land. */
const autoCloseChangeCanLand = (
    pendings: readonly PerpsPendingTradingAction[],
    marketId: number,
    now: number
): boolean =>
    pendings.some(
        pending =>
            pending.payload.kind === 'autoCloseChange' &&
            pending.marketId === marketId &&
            canStillLand(pending, now)
    );

/** Throws only what leaves the correction for a later pass. */
const checkedTarget = async (
    deps: PerpsRebaseDeps,
    pending: PerpsPendingTradingAction,
    rebase: PerpsPendingAutoCloseRebase,
    finish: () => Promise<void>
): Promise<number | undefined> => {
    const drop = async () => {
        await finish();
        return undefined;
    };
    const now = Number(nowUnixMs());
    const expiry = pending.expiresAtMillis;
    if (expiry === undefined || !(now < expiry)) return drop();
    const ref = triggerOrderRefs(pending)[0];
    if (!ref) return drop();
    if (await deps.journal.pending(rebase.parentOperationId)) return undefined;
    // A step signed under this entry can still move the leg until its transaction expires.
    await deps.serverClock.sync();
    if (canStillLand(pending, deps.serverClock.signingNowMs(now))) return undefined;

    // The venue shows a fill, its legs and the position one read at a time; a
    // state that has not caught up yet gets a short grace before the legs are
    // left as they are.
    const waitForVenue = async () => {
        const since = rebase.entrySettledAtMillis ?? pending.createdAtMillis;
        if (now - since > PERPS_REBASE_SETTLE_WINDOW_MS) await finish();
        return undefined;
    };
    const state = await loadPositionState(deps, pending.marketId, rebase.parentClientOrderIndex);
    if (new Set(state.orders.map(order => order.orderIndex)).size > 1) return drop();
    const filled = finalFilledBase(state.orders);
    if (filled === undefined) return waitForVenue();
    if (!(filled > 0)) return drop();

    const session = await deps.session();
    if (!session) throw new PerpsTradingError('activationRequired');
    const context = await signingContext(deps, session, pending.marketId);
    if (context.accountSnapshot.incompleteReason !== undefined) return waitForVenue();
    const category = ref.role === 'takeProfit' ? 'TakeProfit' : 'StopLoss';
    const order = context.accountSnapshot.restingOrders.find(
        resting =>
            resting.clientOrderIndex === ref.clientOrderIndex && resting.category === category
    );
    if (!order || !order.positionTied || !order.reduceOnly || order.triggerPrice === undefined) {
        return waitForVenue();
    }
    const { pricesMatch } = PerpsLimitOrderChangeSettlement;
    const decimals = context.rules.scale.priceDecimals;
    const restingPrice = PerpsScaled.double(order.triggerPrice, decimals);
    if (!pricesMatch(restingPrice, rebase.originalTriggerPrice)) return drop();

    const { baseDecimals } = context.rules.scale;
    const expectedBase =
        PerpsScaled.scale(rebase.positionBaseBefore ?? 0, baseDecimals, 'nearest') +
        PerpsScaled.scale(filled, baseDecimals, 'nearest');
    // Only a position made of exactly this entry has the entry's average as its own.
    const { position, marginSettings } = context.accountSnapshot;
    if (
        position.kind !== 'Present' ||
        tradeSide(position.side) !== pending.side ||
        position.baseAmount !== expectedBase ||
        marginSettings.kind !== 'Known' ||
        marginSettings.initialMarginBps !== initialMarginBps(rebase.leverage) ||
        context.entryPrice === undefined
    ) {
        return waitForVenue();
    }
    const target = PerpsScaled.double(
        targetPrice({
            rebase,
            side: pending.side,
            entryPrice: context.entryPrice,
            priceDecimals: decimals,
            tick: context.rules.priceTick
        }),
        decimals
    );
    if (!PerpsReviewDrift.near(rebase.originalTriggerPrice, target)) return drop();
    if (rebase.targetPrice !== undefined && !pricesMatch(target, rebase.targetPrice)) {
        return drop();
    }
    if (pricesMatch(target, restingPrice)) return drop();
    if (rebase.targetPrice === undefined) {
        await deps.journal.setRebaseTarget(pending.operationId, target);
    }
    return target;
};

/**
 * The trigger price one ROI leg moves to, checked on a fresh read of the
 * venue. Unset while the correction waits, and once it is dropped because it
 * can no longer apply. It never throws.
 */
const rebaseTarget = async (
    deps: PerpsRebaseDeps,
    pending: PerpsPendingTradingAction,
    rebase: PerpsPendingAutoCloseRebase
): Promise<number | undefined> => {
    const finish = () => deps.journal.removePending(pending.operationId).catch(() => undefined);
    try {
        return await checkedTarget(deps, pending, rebase, finish);
    } catch (e) {
        if (isFinalRefusal(await toPerpsTradingError(e))) await finish();
        return undefined;
    }
};

/** How the service signs a correction: as an Auto Close change nobody is watching. */
export interface PerpsRebaseReplacement<Prepared> {
    readonly prepare: (intent: PerpsAutoCloseChangeIntent) => Promise<Prepared>;
    /**
     * Signs without the password prompt. `admit` runs in the lane right
     * before the change is planned, and refuses the submit by throwing.
     */
    readonly submit: (prepared: Prepared, admit: () => Promise<void>) => Promise<PerpsSubmitResult>;
}

/**
 * Whether the correction is over. A correction is signed once: a change that
 * was signed is never signed again, whatever became of it. A change that
 * failed before anything was signed leaves no trace and is tried next pass.
 */
const replacementSettles = async (
    deps: PerpsRebaseDeps,
    result: PerpsSubmitResult
): Promise<boolean> => {
    switch (result.kind) {
        case 'submitted':
            return true;
        case 'submitUnknown':
            if ((result.pending.signedSteps ?? []).length > 0) return true;
            await deps.journal.removePending(result.pending.operationId).catch(() => undefined);
            return false;
        case 'failed':
            return result.signed === true || isFinalRefusal(result.error);
    }
};

/** The legs the venue holds now, with each corrected leg at its target. */
const correctedAutoClose = async (
    deps: PerpsRebaseDeps,
    session: PerpsAccountSession,
    legs: readonly PerpsPendingTradingAction[],
    targets: ReadonlyMap<string, number>
): Promise<PerpsAutoCloseChangeIntent | undefined> => {
    const { marketId } = legs[0];
    const context = await signingContext(deps, session, marketId);
    if (context.accountSnapshot.incompleteReason !== undefined) return undefined;
    const resting = autoCloseFromTriggerOrders(PerpsChainIntents.restingTriggerOrders(context));
    let takeProfit: PerpsAutoCloseTrigger | undefined = resting?.takeProfit;
    let stopLoss: PerpsAutoCloseTrigger | undefined = resting?.stopLoss;
    for (const leg of legs) {
        const price = targets.get(leg.operationId);
        if (price === undefined) return undefined;
        const role = triggerOrderRefs(leg)[0]?.role;
        if (role === 'takeProfit') takeProfit = { triggerPrice: price };
        else if (role === 'stopLoss') stopLoss = { triggerPrice: price };
    }
    return { marketId, target: { takeProfit, stopLoss }, correctsEntry: true };
};

/**
 * In the lane, right before signing: no Auto Close change of the market can
 * still land, and every leg still checks out at the price prepared for it.
 */
const admitReplacement =
    (
        deps: PerpsRebaseDeps,
        legs: readonly PerpsPendingTradingAction[],
        targets: ReadonlyMap<string, number>
    ) =>
    async (): Promise<void> => {
        const { marketId } = legs[0];
        const pendings = await deps.journal.allPending();
        await deps.serverClock.sync();
        if (autoCloseChangeCanLand(pendings, marketId, deps.serverClock.signingNowMs())) {
            throw new PerpsTradingError('operationInProgress');
        }
        for (const leg of legs) {
            const current = await deps.journal.pending(leg.operationId);
            const confirmed =
                current?.payload.kind === 'autoCloseRebase'
                    ? await rebaseTarget(deps, current, current.payload.rebase)
                    : undefined;
            const prepared = targets.get(leg.operationId);
            if (
                confirmed === undefined ||
                prepared === undefined ||
                !PerpsLimitOrderChangeSettlement.pricesMatch(confirmed, prepared)
            ) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
        }
    };

/** `true` once the legs of this entry need nothing more. */
const replaceEntry = async <Prepared>(
    deps: PerpsRebaseDeps,
    replacement: PerpsRebaseReplacement<Prepared>,
    legs: readonly PerpsPendingTradingAction[],
    targets: ReadonlyMap<string, number>
): Promise<boolean> => {
    let intent: PerpsAutoCloseChangeIntent | undefined;
    try {
        const session = await deps.session();
        if (!session) return false;
        intent = await correctedAutoClose(deps, session, legs, targets);
    } catch {
        return false;
    }
    if (!intent) return false;
    try {
        const prepared = await replacement.prepare(intent);
        const result = await replacement.submit(prepared, admitReplacement(deps, legs, targets));
        return await replacementSettles(deps, result);
    } catch (e) {
        return isFinalRefusal(await toPerpsTradingError(e));
    }
};

/**
 * Moves the ROI legs of every filled entry to its actual average entry. A
 * position-tied leg cannot be modified in place, so the legs of one entry are
 * replaced together, as a user's Auto Close edit replaces them: a leg that
 * needs no correction is placed again at its own price. An entry waits while
 * any of its legs is unconfirmed, or while an Auto Close change of its market
 * can still land. Run it outside the account's lane: the change takes the
 * lane to sign. It never throws.
 */
const replaceLegs = async <Prepared>(
    deps: PerpsRebaseDeps,
    replacement: PerpsRebaseReplacement<Prepared>
): Promise<void> => {
    const journaled = await deps.journal.allPending().catch(() => undefined);
    const targets = new Map<string, number>();
    for (const pending of journaled ?? []) {
        if (pending.payload.kind !== 'autoCloseRebase') continue;
        const target = await rebaseTarget(deps, pending, pending.payload.rebase);
        if (target !== undefined) targets.set(pending.operationId, target);
    }
    if (targets.size === 0) return;

    const pendings = await deps.journal.allPending().catch(() => undefined);
    if (!pendings) return;
    const entries = new Map<string, PerpsPendingTradingAction[]>();
    for (const pending of pendings) {
        if (pending.payload.kind !== 'autoCloseRebase') continue;
        const parent = pending.payload.rebase.parentOperationId;
        entries.set(parent, [...(entries.get(parent) ?? []), pending]);
    }
    await deps.serverClock.sync();
    const now = deps.serverClock.signingNowMs();
    for (const legs of entries.values()) {
        if (!legs.every(leg => targets.has(leg.operationId))) continue;
        if (autoCloseChangeCanLand(pendings, legs[0].marketId, now)) continue;
        if (await replaceEntry(deps, replacement, legs, targets)) {
            for (const leg of legs) {
                await deps.journal.removePending(leg.operationId).catch(() => undefined);
            }
        }
    }
};

/**
 * Finishes the Auto Close changes a closed app cut short after the new legs
 * were placed and before the old ones were cancelled. Such a change never
 * confirms, and the extra legs refuse every later edit of the market. The old
 * legs are cancelled once no step of the market's Auto Close changes can still
 * land, and only while every new leg rests. Run it outside the account's lane:
 * the cancel takes the lane to sign. It never throws.
 */
const cancelLeftovers = async <Prepared>(
    deps: PerpsRebaseDeps,
    replacement: PerpsRebaseReplacement<Prepared>
): Promise<void> => {
    const pendings = await deps.journal.allPending().catch(() => undefined);
    if (!pendings) return;
    try {
        await deps.serverClock.sync();
    } catch {
        return;
    }
    const now = deps.serverClock.signingNowMs();
    const admit = (marketId: number) => async (): Promise<void> => {
        const latest = await deps.journal.allPending();
        await deps.serverClock.sync();
        if (autoCloseChangeCanLand(latest, marketId, deps.serverClock.signingNowMs())) {
            throw new PerpsTradingError('operationInProgress');
        }
    };
    for (const pending of pendings) {
        if (pending.payload.kind !== 'autoCloseChange') continue;
        const keeps = triggerOrderRefs(pending).map(ref => ref.clientOrderIndex);
        const drops = pending.payload.change.restingOrderIndexes;
        if (keeps.length === 0 || drops.length === 0) continue;
        if (autoCloseChangeCanLand(pendings, pending.marketId, now)) continue;
        const unanswered = (pending.signedSteps ?? []).some(
            step => step.state === 'signed' || step.state === 'sending'
        );
        if (unanswered) continue;
        try {
            const prepared = await replacement.prepare({
                marketId: pending.marketId,
                target: {},
                leftovers: { keeps, drops },
                correctsEntry: true
            });
            await replacement.submit(prepared, admit(pending.marketId));
        } catch {
            // The new legs do not rest yet, or the old ones are gone: a later pass reads again.
        }
    }
};

export const PerpsAutoCloseRebase = {
    followUps,
    finalFilledBase,
    targetPrice,
    rebaseTarget,
    replaceLegs,
    cancelLeftovers
} as const;
