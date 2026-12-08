import type { PerpsPendingJournal } from './perpsPendingJournal';
import { blocksPositionOrders, isBackgroundCorrection } from './perpsPendingModels';
import type { PerpsPendingSignedStep, PerpsPendingTradingAction } from './perpsPendingModels';
import { PerpsPendingReconcile } from './perpsPendingReconcile';
import type { PerpsSubmitLane } from './perpsSubmitLane';
import { toPerpsTradingError } from './perpsTradingErrorMapper';
import { isPerpsReconcileSettled, reconcilePerpsPending } from './perpsTradingReconcile';
import type { PerpsReconcileDeps } from './perpsTradingReconcile';

const saveStep = (
    journal: PerpsPendingJournal,
    pending: PerpsPendingTradingAction,
    step: PerpsPendingSignedStep
): Promise<void> =>
    journal.appendSignedStep({
        operationId: pending.operationId,
        step,
        refs: pending.orderRefs ?? []
    });

/**
 * Sends a step that was signed and never sent. `refused` ends the operation:
 * the venue refused the step and nothing of the operation is on it.
 */
const sendUnsent = async (
    deps: PerpsReconcileDeps,
    lane: PerpsSubmitLane,
    pending: PerpsPendingTradingAction,
    signed: PerpsPendingSignedStep
): Promise<'sent' | 'refused' | 'unknown'> => {
    try {
        await saveStep(deps.journal, pending, { ...signed, state: 'sending' });
        await lane.send(signed.txType, signed.txInfo, signed.txHash, signed.nonce);
        await saveStep(deps.journal, pending, { ...signed, state: 'accepted' });
        return 'sent';
    } catch (e) {
        const error = await toPerpsTradingError(e);
        if (PerpsPendingReconcile.refusedSendSettles(error, pending)) {
            if (!isBackgroundCorrection(pending)) deps.onSettled?.(pending, false);
            await deps.journal.removePending(pending.operationId, true).catch(() => undefined);
            return 'refused';
        }
        await saveStep(deps.journal, pending, { ...signed, state: 'unknown' }).catch(
            () => undefined
        );
        return 'unknown';
    }
};

/**
 * Brings every operation the journal holds to an answer, and returns the
 * markets where one is still unresolved and could collide with a new order.
 * Call it inside the account's lane, so that no submit signs while a step
 * left over from an earlier run is being sent. The auto-close corrections
 * wait in the journal: each signs through a submit of its own, which takes
 * the lane.
 */
export const recoverPerpsPending = async (
    deps: PerpsReconcileDeps,
    lane: PerpsSubmitLane,
    excludingOperationId?: string
): Promise<Set<number>> => {
    await deps.journal.cleanupPending();
    const unresolved = new Set<number>();
    await deps.serverClock.sync();
    const now = deps.serverClock.signingNowMs();
    for (const pending of await deps.journal.allPending()) {
        if (pending.operationId === excludingOperationId) continue;
        if (pending.payload.kind === 'autoCloseRebase') continue;

        const interrupted = PerpsPendingReconcile.interruptedSend(pending);
        if (interrupted) {
            await saveStep(deps.journal, pending, interrupted).catch(() => undefined);
        }
        const unsent = PerpsPendingReconcile.unsentStep(pending);
        if (unsent) {
            const outcome = await sendUnsent(deps, lane, pending, unsent);
            if (outcome === 'refused') continue;
            if (outcome === 'unknown') {
                if (blocksPositionOrders(pending, now)) unresolved.add(pending.marketId);
                continue;
            }
        }
        const current =
            (await deps.journal.pending(pending.operationId).catch(() => undefined)) ?? pending;
        const result = await reconcilePerpsPending(deps, current);
        if (!isPerpsReconcileSettled(result) && blocksPositionOrders(current, now)) {
            unresolved.add(pending.marketId);
        }
    }
    return unresolved;
};

/**
 * The part of recovery that needs no trading key, for a session whose key is
 * not unlocked yet, as after a reload: an operation whose send was cut short
 * or never answered is read back from the venue, which takes the wallet's own
 * credentials only. Everything else waits for the key; nothing is signed or
 * sent here.
 */
export const reconcilePerpsPendingWithoutKey = async (deps: PerpsReconcileDeps): Promise<void> => {
    await deps.journal.cleanupPending();
    for (const pending of await deps.journal.allPending()) {
        if (pending.payload.kind === 'autoCloseRebase') continue;
        // Only a step whose send went out unanswered is read back here. An
        // entry with no such step may be another tab between its submit steps,
        // and reading it now would settle that operation under it.
        const answerless = (pending.signedSteps ?? []).some(
            step => step.state === 'unknown' || step.state === 'sending'
        );
        if (!answerless || PerpsPendingReconcile.unsentStep(pending)) continue;
        const interrupted = PerpsPendingReconcile.interruptedSend(pending);
        if (interrupted) {
            await saveStep(deps.journal, pending, interrupted).catch(() => undefined);
        }
        const current =
            (await deps.journal.pending(pending.operationId).catch(() => undefined)) ?? pending;
        await reconcilePerpsPending(deps, current).catch(() => undefined);
    }
};

const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60_000;

/**
 * Repeats recovery until the journal is empty, waiting 5 s, 10 s, 20 s, 40 s
 * and then a minute between passes that left something behind. A new request
 * starts the waits over.
 */
export class PerpsTradingRecovery {
    private running = false;

    private requested = false;

    private unfinishedPasses = 0;

    private retry: ReturnType<typeof setTimeout> | undefined;

    private stopped = false;

    /** `recover` answers `true` once nothing is left to recover. */
    constructor(private readonly recover: () => Promise<boolean>) {}

    request(): void {
        this.unfinishedPasses = 0;
        this.schedule();
    }

    stop(): void {
        this.stopped = true;
        if (this.retry !== undefined) clearTimeout(this.retry);
        this.retry = undefined;
    }

    private schedule(): void {
        if (this.stopped) return;
        if (this.retry !== undefined) clearTimeout(this.retry);
        this.retry = undefined;
        if (this.running) {
            this.requested = true;
            return;
        }
        this.running = true;
        this.recover()
            .catch(() => false)
            .then(done => {
                this.running = false;
                if (this.stopped) return;
                if (this.requested) {
                    this.requested = false;
                    this.schedule();
                    return;
                }
                if (done) return;
                const delay = Math.min(
                    RETRY_BASE_MS * 2 ** Math.min(this.unfinishedPasses, 4),
                    RETRY_MAX_MS
                );
                this.unfinishedPasses += 1;
                this.retry = setTimeout(() => this.schedule(), delay);
            });
    }
}
