import type { PerpsExecutionDelegate } from '@tonkeeper/chainkit';
import { v4 as uuidv4 } from 'uuid';

import { PerpsAutoCloseChangePlanner } from './perpsAutoCloseChange';
import { PerpsAutoCloseRebase } from './perpsAutoCloseRebase';
import { PerpsLimitOrderChangeSettlement } from './perpsChangeSettlement';
import { PerpsChainIntents } from './perpsChainIntents';
import type {
    PerpsAutoCloseChangeIntent,
    PerpsLimitOrderChangeIntent,
    PerpsMarginChangeIntent,
    PerpsOpenMarketIntent,
    PerpsSizeChangeIntent
} from './perpsChainIntents';
import {
    blocksPositionOrders,
    isBackgroundCorrection,
    leavesRestingOrder,
    signedAutoCloseOf
} from './perpsPendingModels';
import type {
    PerpsLimitPlacement,
    PerpsPendingPayload,
    PerpsPendingTradingAction
} from './perpsPendingModels';
import type { PerpsPlannedTrade } from './perpsPlannerHost';
import { perpsExclusive } from './perpsExclusive';
import { PerpsPlannerMapping } from './perpsPlannerMapping';
import { PerpsReviewDrift } from './perpsReviewDrift';
import { PerpsScaled } from './perpsScaled';
import { PerpsTradingError } from './perpsTradingError';
import { toPerpsTradingError } from './perpsTradingErrorMapper';
import {
    planAutoCloseChange,
    planLimitOrderChange,
    planMarginChange,
    planSizeChange
} from './perpsTradingChangePlans';
import type {
    PerpsAutoClose,
    PerpsAutoCloseChangeReview,
    PerpsCloseReview,
    PerpsLimitOrderChangeReview,
    PerpsMarginChangeLimits,
    PerpsMarginChangeReview,
    PerpsOpenOrderReview,
    PerpsSizeChangeLimits,
    PerpsSizeChangeReview,
    PerpsTradeSide,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';
import {
    perpsSigningKey,
    planClose,
    planOpen,
    reviewContext,
    signingContext
} from './perpsTradingPlans';
import type { PerpsPlanDeps, PerpsPlannedOpen } from './perpsTradingPlans';
import { reconcilePerpsPendingWithoutKey, recoverPerpsPending } from './perpsTradingRecovery';
import { restingTriggerOrders } from './perpsTradingReads';
import { reconcilePerpsPending } from './perpsTradingReconcile';
import type { PerpsReconcileResult } from './perpsTradingReconcile';
import { perpsTradeLockName, submitPerpsOperation } from './perpsTradingSubmit';
import type {
    PerpsAccountSession,
    PerpsPreparedAction,
    PerpsSubmitDeps,
    PerpsSubmitResult
} from './perpsTradingSubmit';

export interface PerpsPreparedOpen extends PerpsPreparedAction {
    readonly intent: PerpsOpenMarketIntent;
    readonly review: PerpsOpenOrderReview;
}

export interface PerpsPreparedClose extends PerpsPreparedAction {
    readonly review: PerpsCloseReview;
}

export interface PerpsPreparedSizeChange extends PerpsPreparedAction {
    readonly intent: PerpsSizeChangeIntent;
    readonly review: PerpsSizeChangeReview;
    /** The auto-close target as the planner rounded it; unset when the change leaves the legs alone. */
    readonly normalizedAutoClose?: PerpsAutoClose;
}

/** What the size-change screen shows, with the auto-close target as the planner rounded it. */
export interface PerpsSizeChangePreview {
    readonly review: PerpsSizeChangeReview;
    /** Unset when the change leaves the legs alone. */
    readonly normalizedAutoClose?: PerpsAutoClose;
}

export interface PerpsPreparedMarginChange extends PerpsPreparedAction {
    readonly intent: PerpsMarginChangeIntent;
    readonly review: PerpsMarginChangeReview;
}

export interface PerpsPreparedAutoCloseChange extends PerpsPreparedAction {
    readonly intent: PerpsAutoCloseChangeIntent;
    readonly review: PerpsAutoCloseChangeReview;
}

export interface PerpsPreparedLimitOrderChange extends PerpsPreparedAction {
    readonly intent: PerpsLimitOrderChangeIntent;
    readonly review: PerpsLimitOrderChangeReview;
}

/** Placeholders for an intent that is only measured: nothing is reserved for it. */
const PROBE_ORDER_INDICES = { order: 1n, takeProfit: 2n, stopLoss: 3n } as const;

/** How long before its expiry a TP/SL leg is placed again. */
const AUTO_CLOSE_RENEWAL_LEAD_SECONDS = 7 * 24 * 60 * 60;

export type PerpsTradingServiceDeps = Omit<PerpsSubmitDeps, 'recover'> & PerpsPlanDeps;

const attempt = async <T>(body: () => Promise<T>): Promise<T> => {
    try {
        return await body();
    } catch (e) {
        throw await toPerpsTradingError(e);
    }
};

const limitPlacement = (
    prepared: PerpsPreparedOpen,
    planned: PerpsPlannedOpen,
    expiresAtMillis: number | undefined
): PerpsLimitPlacement | undefined => {
    const { intent } = planned.planned;
    if (
        prepared.intent.limitPrice === undefined ||
        intent.kind !== 'Open' ||
        expiresAtMillis === undefined
    ) {
        return undefined;
    }
    return {
        marketId: prepared.marketId,
        clientOrderIndex: intent.clientOrderIndex,
        marginUsd: planned.review.marginUsd,
        leverage: prepared.intent.leverage,
        baseSize: planned.review.baseSize,
        expiresAtMillis
    };
};

/**
 * One wallet's trading on Lighter. A review plans on a read-only scope and
 * signs nothing; a submit plans again inside the account's lane, right before
 * it signs, and leaves the operation in the journal until `reconcile` settles
 * it. Failures are thrown as `PerpsTradingError`, except from `submit*`,
 * whose result says whether the order may be on the venue.
 */
export class PerpsTradingService {
    private readonly submitDeps: PerpsSubmitDeps;

    constructor(private readonly deps: PerpsTradingServiceDeps) {
        this.submitDeps = {
            ...deps,
            recover: (excluding, lane) => recoverPerpsPending(deps, lane, excluding)
        };
    }

    /**
     * Settles what a first trade needs besides the trading key while the seed
     * is open: the account tier, whose fee is part of the price a review shows,
     * and the integrator approval, which the owner key signs. A submit does
     * whatever is left undone here.
     */
    async prepareTrading(mnemonic: string[]): Promise<void> {
        const { integrator, accountTier } = this.submitDeps;
        const session = await this.submitDeps.session();
        if (!session) return;
        const approve = async () => {
            if (!integrator) return;
            await perpsExclusive(perpsTradeLockName(this.deps.walletId), async () => {
                const approval = await integrator.prepare(session, false, mnemonic);
                if (approval === undefined) return;
                const lane = this.submitDeps.lane(session);
                await lane.run(() => integrator.submit(approval, session, lane));
            });
        };
        await Promise.all([accountTier?.(session), approve()]);
    }

    /**
     * Reads the market as `submitOpen` does, so that the review and the plan
     * signed agree on whether a leverage update comes first.
     */
    previewOpen(intent: PerpsOpenMarketIntent): Promise<PerpsOpenOrderReview> {
        return attempt(async () => {
            const context = await reviewContext(
                this.deps,
                intent.marketId,
                PerpsPlannerMapping.initialMarginBps(intent.leverage)
            );
            return (await planOpen(this.deps, intent, context)).review;
        });
    }

    /**
     * The least margin the venue takes for this open, read fresh from its
     * market; the intent's own margin is not used. Signs and reserves nothing.
     */
    minimumOpenMarginUsd(intent: PerpsOpenMarketIntent): Promise<number> {
        return attempt(async () => {
            const context = await reviewContext(this.deps, intent.marketId);
            const open = PerpsChainIntents.open(
                { ...intent, marginUsd: '1', autoClose: undefined },
                context,
                uuidv4(),
                PROBE_ORDER_INDICES
            );
            return this.deps.host.minimumOpenMarginUsd(open, context);
        });
    }

    /** The open the confirm screen reviewed, ready for `submitOpen`; it plans nothing. */
    openSubmission(intent: PerpsOpenMarketIntent, review: PerpsOpenOrderReview): PerpsPreparedOpen {
        return {
            operationId: uuidv4(),
            walletId: this.deps.walletId,
            marketId: intent.marketId,
            intent,
            review
        };
    }

    submitOpen(prepared: PerpsPreparedOpen): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(this.submitDeps, prepared, async session => {
            const { intent } = prepared;
            const planned = await planOpen(
                this.deps,
                intent,
                await signingContext(
                    this.deps,
                    session,
                    intent.marketId,
                    PerpsPlannerMapping.initialMarginBps(intent.leverage)
                ),
                prepared.operationId
            );
            if (!PerpsReviewDrift.open(prepared.review, planned.review)) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            const action = this.pending(prepared, intent.side, {
                kind: 'open',
                limitPrice: intent.limitPrice,
                autoClose: planned.autoClose
            });
            const pending = { ...action, expectedBaseSize: planned.review.baseSize };
            const placement = limitPlacement(prepared, planned, pending.expiresAtMillis);
            if (placement) {
                await this.deps.journal.savePlacement(placement).catch(() => undefined);
            }
            const execute = this.execute(planned.planned, session);
            return {
                pending,
                followUps: PerpsAutoCloseRebase.followUps({
                    pending,
                    planned: planned.planned,
                    takeProfitROIPercent: intent.takeProfitROIPercent,
                    stopLossROIPercent: intent.stopLossROIPercent,
                    leverage: intent.leverage
                }),
                execute: async execution => {
                    await execute(execution);
                    await this.confirmAutoClose(
                        prepared.operationId,
                        prepared.marketId,
                        planned.autoClose
                    );
                }
            };
        });
    }

    previewClose(marketId: number): Promise<PerpsCloseReview> {
        return attempt(async () => {
            const context = await reviewContext(this.deps, marketId);
            return (await planClose(this.deps, marketId, context)).review;
        });
    }

    /** The close the confirm screen reviewed, ready for `submitClose`; it plans nothing. */
    closeSubmission(marketId: number, review: PerpsCloseReview): PerpsPreparedClose {
        return { operationId: uuidv4(), walletId: this.deps.walletId, marketId, review };
    }

    submitClose(prepared: PerpsPreparedClose): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(this.submitDeps, prepared, async session => {
            const planned = await planClose(
                this.deps,
                prepared.marketId,
                await signingContext(this.deps, session, prepared.marketId),
                prepared.operationId
            );
            if (!PerpsReviewDrift.close(prepared.review, planned.review)) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            const baseSize = PerpsScaled.double(
                planned.baseAmount,
                planned.planned.context.rules.scale.baseDecimals
            );
            return {
                pending: {
                    ...this.pending(prepared, prepared.review.side, { kind: 'close' }),
                    expectedBaseSize: baseSize,
                    positionBaseSizeBefore: baseSize
                },
                execute: this.execute(planned.planned, session)
            };
        });
    }

    previewSizeChange(intent: PerpsSizeChangeIntent): Promise<PerpsSizeChangePreview> {
        return attempt(async () => {
            const context = await reviewContext(this.deps, intent.marketId);
            const planned = await planSizeChange(this.deps, intent, context);
            return {
                review: planned.review,
                normalizedAutoClose: planned.normalizedAutoClose
            };
        });
    }

    /** The size change the confirm screen reviewed, ready for `submitSizeChange`; it plans nothing. */
    sizeChangeSubmission(
        intent: PerpsSizeChangeIntent,
        preview: PerpsSizeChangePreview
    ): PerpsPreparedSizeChange {
        return {
            operationId: uuidv4(),
            walletId: this.deps.walletId,
            marketId: intent.marketId,
            intent,
            review: preview.review,
            normalizedAutoClose: preview.normalizedAutoClose
        };
    }

    submitSizeChange(prepared: PerpsPreparedSizeChange): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(this.submitDeps, prepared, async session => {
            const planned = await planSizeChange(
                this.deps,
                prepared.intent,
                await signingContext(this.deps, session, prepared.intent.marketId),
                prepared.operationId,
                prepared.normalizedAutoClose
            );
            if (!PerpsReviewDrift.sizeChange(prepared.review, planned.review)) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            const { baseSize } = planned.review;
            const pending = this.pending(prepared, PerpsPlannerMapping.tradeSide(planned.side), {
                kind: 'sizeChange',
                change: {
                    direction: prepared.intent.direction,
                    baseSizeBefore: PerpsScaled.double(
                        planned.baseAmount,
                        planned.planned.context.rules.scale.baseDecimals
                    ),
                    expectedBaseDelta: Math.abs(baseSize.new - baseSize.old)
                },
                autoClose: planned.pendingAutoClose
            });
            const execute = this.execute(planned.planned, session);
            return {
                pending,
                followUps: PerpsAutoCloseRebase.followUps({
                    pending,
                    planned: planned.planned,
                    takeProfitROIPercent: prepared.intent.takeProfitROIPercent,
                    stopLossROIPercent: prepared.intent.stopLossROIPercent,
                    leverage: planned.planned.context.leverage
                }),
                execute: async execution => {
                    await execute(execution);
                    const { pendingAutoClose } = planned;
                    if (pendingAutoClose) {
                        await this.confirmAutoClose(
                            prepared.operationId,
                            prepared.marketId,
                            pendingAutoClose.target
                        );
                    }
                }
            };
        });
    }

    previewMarginChange(intent: PerpsMarginChangeIntent): Promise<PerpsMarginChangeReview> {
        return attempt(async () => {
            const context = await reviewContext(this.deps, intent.marketId);
            return (await planMarginChange(this.deps, intent, context)).review;
        });
    }

    /**
     * The margin change the confirm screen reviewed, ready for `submitMarginChange`;
     * it plans nothing. Refuses a reduce that would put the position within reach
     * of liquidation at once.
     */
    marginChangeSubmission(
        intent: PerpsMarginChangeIntent,
        review: PerpsMarginChangeReview
    ): PerpsPreparedMarginChange {
        if (intent.direction === 'reduce' && review.isImmediateRisk) {
            throw new PerpsTradingError('immediateLiquidationRisk');
        }
        return {
            operationId: uuidv4(),
            walletId: this.deps.walletId,
            marketId: intent.marketId,
            intent,
            review
        };
    }

    submitMarginChange(prepared: PerpsPreparedMarginChange): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(this.submitDeps, prepared, async session => {
            const planned = await planMarginChange(
                this.deps,
                prepared.intent,
                await signingContext(this.deps, session, prepared.intent.marketId),
                prepared.operationId
            );
            if (prepared.intent.direction === 'reduce' && planned.isImmediateRisk) {
                throw new PerpsTradingError('immediateLiquidationRisk');
            }
            if (!PerpsReviewDrift.marginChange(prepared.review, planned.review)) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            return {
                pending: this.pending(prepared, PerpsPlannerMapping.tradeSide(planned.side), {
                    kind: 'marginChange',
                    change: {
                        direction: prepared.intent.direction,
                        allocatedMarginBefore: PerpsScaled.double(
                            planned.allocatedBefore,
                            planned.planned.context.rules.scale.quoteDecimals
                        ),
                        amountUsd: planned.amountUsd
                    }
                }),
                execute: this.execute(planned.planned, session)
            };
        });
    }

    /**
     * There is no preview: the sheet's Set is the confirmation. A target the
     * venue already holds fails with `nothingToChange`.
     */
    prepareAutoCloseChange(
        intent: PerpsAutoCloseChangeIntent
    ): Promise<PerpsPreparedAutoCloseChange> {
        return attempt(async () => {
            const session = await this.requireSession();
            const planned = await planAutoCloseChange(
                this.deps,
                intent,
                await signingContext(this.deps, session, intent.marketId)
            );
            return {
                operationId: planned.operationId,
                walletId: this.deps.walletId,
                marketId: intent.marketId,
                intent,
                review: planned.review
            };
        });
    }

    submitAutoCloseChange(prepared: PerpsPreparedAutoCloseChange): Promise<PerpsSubmitResult> {
        return this.signAutoCloseChange(prepared, true);
    }

    /** `admit` runs in the lane before planning; it refuses the submit by throwing. */
    private signAutoCloseChange(
        prepared: PerpsPreparedAutoCloseChange,
        mayAskForSeed: boolean,
        admit?: () => Promise<void>
    ): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(
            this.submitDeps,
            prepared,
            async session => {
                await admit?.();
                const planned = await planAutoCloseChange(
                    this.deps,
                    prepared.intent,
                    await signingContext(this.deps, session, prepared.intent.marketId),
                    prepared.operationId
                );
                if (!PerpsReviewDrift.autoCloseChange(prepared.review, planned.review)) {
                    throw new PerpsTradingError('stalePreparedTransaction');
                }
                const execute = this.execute(planned.planned, session);
                return {
                    pending: this.pending(prepared, planned.review.side, {
                        kind: 'autoCloseChange',
                        change: {
                            target: planned.review.new,
                            restingOrderIndexes: planned.cancelIndexes,
                            ...(prepared.intent.correctsEntry ? { correctsEntry: true } : {})
                        }
                    }),
                    execute: async execution => {
                        await execute(execution);
                        await this.confirmAutoClose(
                            prepared.operationId,
                            prepared.marketId,
                            planned.review.new
                        );
                    }
                };
            },
            { mayAskForSeed }
        );
    }

    /**
     * Reads the order the change targets and plans it under the signing key,
     * for the review the user confirms. A cancel of an order already gone,
     * or a price the order already holds, fails with `nothingToChange`.
     */
    prepareLimitOrderChange(
        intent: PerpsLimitOrderChangeIntent
    ): Promise<PerpsPreparedLimitOrderChange> {
        return attempt(async () => {
            // An index the backend could not carry exactly reads as zero and names no order.
            if (intent.orderIndex <= 0n) {
                throw new PerpsTradingError('validation', 'order index is unknown');
            }
            if (
                intent.kind === 'modify' &&
                !(Number.isFinite(intent.limitPrice) && intent.limitPrice > 0)
            ) {
                throw new PerpsTradingError('validation', 'limit price is empty or invalid');
            }
            const session = await this.requireSession();
            const planned = await planLimitOrderChange(this.deps, intent, session);
            return {
                operationId: planned.operationId,
                walletId: this.deps.walletId,
                marketId: intent.marketId,
                intent,
                review: planned.review
            };
        });
    }

    /**
     * Signs the change only for the order the review showed: the same venue
     * index and, for a modify, the same old price and the same size.
     */
    submitLimitOrderChange(prepared: PerpsPreparedLimitOrderChange): Promise<PerpsSubmitResult> {
        return submitPerpsOperation(this.submitDeps, prepared, async session => {
            const planned = await planLimitOrderChange(
                this.deps,
                prepared.intent,
                session,
                prepared.operationId
            );
            const shown = prepared.review;
            const signed = planned.review;
            if (signed.order.orderIndex !== shown.order.orderIndex || signed.kind !== shown.kind) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            if (
                shown.kind === 'modify' &&
                (!PerpsLimitOrderChangeSettlement.pricesMatch(
                    signed.order.limitPrice,
                    shown.order.limitPrice
                ) ||
                    signed.limitPrice === undefined ||
                    shown.limitPrice === undefined ||
                    !PerpsLimitOrderChangeSettlement.pricesMatch(
                        signed.limitPrice,
                        shown.limitPrice
                    ) ||
                    !PerpsReviewDrift.sameAmount(shown.baseAmount, signed.baseAmount))
            ) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            return {
                pending: this.pending(prepared, signed.order.side, {
                    kind: 'limitOrderChange',
                    change: {
                        orderIndex: signed.order.orderIndex,
                        kind: signed.kind,
                        limitPrice: signed.limitPrice,
                        orderId:
                            typeof signed.order.id === 'string' && signed.order.id
                                ? signed.order.id
                                : undefined
                    }
                }),
                execute: this.execute(planned.planned, session)
            };
        });
    }

    /** Read fresh from the market; signs and reserves nothing. */
    marginChangeLimits(marketId: number): Promise<PerpsMarginChangeLimits> {
        return attempt(async () =>
            this.deps.host.marginChangeLimits(await reviewContext(this.deps, marketId))
        );
    }

    /** Read fresh from the market; signs and reserves nothing. */
    sizeChangeLimits(marketId: number): Promise<PerpsSizeChangeLimits> {
        return attempt(async () =>
            this.deps.host.sizeChangeLimits(await reviewContext(this.deps, marketId))
        );
    }

    /** The legs the venue holds for a market; unset when neither the screen nor the position can say. */
    restingTriggerOrders(
        marketId: number,
        side: PerpsTradeSide
    ): Promise<PerpsTriggerOrderSummary[] | undefined> {
        return attempt(() => restingTriggerOrders(this.deps, marketId, side));
    }

    reconcile(pending: PerpsPendingTradingAction): Promise<PerpsReconcileResult> {
        return reconcilePerpsPending(this.deps, pending);
    }

    /** The operations the user started; background corrections are left out. */
    async pendingOperations(): Promise<PerpsPendingTradingAction[]> {
        return (await this.deps.journal.allPending()).filter(
            pending => !isBackgroundCorrection(pending)
        );
    }

    /**
     * `true` once the journal holds nothing; run it at launch and after a
     * failed pass. Before the trading key is unlocked, operations are still
     * read back from the venue; only what has to be sent waits for the key.
     */
    async recoverInterruptedOperations(): Promise<boolean> {
        try {
            if ((await this.deps.journal.allPending()).length === 0) return true;
            const session = await this.deps.session();
            if (!session) {
                await reconcilePerpsPendingWithoutKey(this.deps);
                return (await this.deps.journal.allPending()).length === 0;
            }
            const lane = this.deps.lane(session);
            await perpsExclusive(perpsTradeLockName(this.deps.walletId), () =>
                lane.run(() => recoverPerpsPending(this.deps, lane))
            );
            const replacement = {
                prepare: (intent: PerpsAutoCloseChangeIntent) =>
                    this.prepareAutoCloseChange(intent),
                submit: (prepared: PerpsPreparedAutoCloseChange, admit: () => Promise<void>) =>
                    this.signAutoCloseChange(prepared, false, admit)
            };
            await PerpsAutoCloseRebase.replaceLegs(this.deps, replacement);
            await PerpsAutoCloseRebase.cancelLeftovers(this.deps, replacement);
            return (await this.deps.journal.allPending()).length === 0;
        } catch {
            return false;
        }
    }

    /**
     * Places again the TP/SL legs of `marketIds` that expire within a week.
     * Only legs this device signed are renewed, and only while the venue
     * holds them at the prices signed: what the backend reports is checked
     * against that record, never taken as the price. `true` once every
     * market was read and needs nothing more.
     */
    renewExpiringAutoClose(marketIds: number[]): Promise<boolean> {
        return perpsExclusive(`renew:${this.deps.walletId}`, () =>
            this.renewExpiringAutoCloseLocked(marketIds)
        );
    }

    private async renewExpiringAutoCloseLocked(marketIds: number[]): Promise<boolean> {
        const session = await this.deps.session().catch(() => undefined);
        if (!session) return false;
        const blocked = await this.marketsBlockedByPending();
        const deadline =
            Number(PerpsPlannerMapping.nowUnixMs() / 1000n) + AUTO_CLOSE_RENEWAL_LEAD_SECONDS;
        let everyMarketSettled = true;
        for (const marketId of marketIds) {
            if (blocked.has(marketId)) {
                everyMarketSettled = false;
                continue;
            }
            let resting: PerpsTriggerOrderSummary[];
            try {
                const context = await signingContext(this.deps, session, marketId);
                if (context.accountSnapshot.incompleteReason !== undefined) {
                    everyMarketSettled = false;
                    continue;
                }
                resting = PerpsChainIntents.restingTriggerOrders(context);
            } catch {
                everyMarketSettled = false;
                continue;
            }
            const expiring = resting.some(
                order => order.expiresAtSeconds > 0 && order.expiresAtSeconds < deadline
            );
            if (!expiring) continue;
            let signed: PerpsAutoClose | undefined;
            try {
                signed = signedAutoCloseOf(
                    await this.deps.journal.confirmedAutoCloseLegs(),
                    marketId,
                    resting
                );
            } catch {
                everyMarketSettled = false;
                continue;
            }
            if (!signed || !PerpsAutoCloseChangePlanner.matches(signed, resting)) continue;
            let prepared: PerpsPreparedAutoCloseChange;
            try {
                prepared = await this.prepareAutoCloseChange({
                    marketId,
                    target: signed,
                    renewsExpiry: true
                });
            } catch {
                everyMarketSettled = false;
                continue;
            }
            // Nobody is there to type the password: a renewal that needs a new
            // integrator approval waits for a trade the user starts.
            const result = await this.signAutoCloseChange(prepared, false);
            if (result.kind === 'failed') everyMarketSettled = false;
        }
        return everyMarketSettled;
    }

    /** Markets where an unfinished operation could still collide with a new order. */
    async marketsBlockedByPending(): Promise<Set<number>> {
        const pendings = await this.deps.journal.allPending().catch(() => []);
        await this.deps.serverClock.sync();
        const now = this.deps.serverClock.signingNowMs();
        return new Set(
            pendings.filter(pending => blocksPositionOrders(pending, now)).map(p => p.marketId)
        );
    }

    private async requireSession(): Promise<PerpsAccountSession> {
        const session = await this.deps.session();
        if (!session) throw new PerpsTradingError('activationRequired');
        return session;
    }

    /** What a renewal may sign again: the TP/SL prices this device signed for a market. */
    private async confirmAutoClose(
        operationId: string,
        marketId: number,
        target: PerpsAutoClose | undefined
    ): Promise<void> {
        try {
            const pending = await this.deps.journal.pending(operationId);
            await this.deps.journal.confirmAutoClose(marketId, pending?.orderRefs ?? [], target);
        } catch {
            // A record that is not written only means no automatic renewal.
        }
    }

    private execute(planned: PerpsPlannedTrade, session: PerpsAccountSession) {
        return async (execution: PerpsExecutionDelegate) =>
            this.deps.host.execute(
                planned,
                await perpsSigningKey(this.deps, session.accountIndex),
                execution
            );
    }

    private pending(
        prepared: PerpsPreparedAction,
        side: PerpsTradeSide,
        payload: PerpsPendingPayload
    ): PerpsPendingTradingAction {
        return {
            operationId: prepared.operationId,
            createdAtMillis: Date.now(),
            walletId: prepared.walletId,
            marketId: prepared.marketId,
            side,
            payload,
            expiresAtMillis: leavesRestingOrder(payload)
                ? Number(PerpsChainIntents.orderExpiryUnixMs(PerpsPlannerMapping.nowUnixMs()))
                : undefined
        };
    }
}
