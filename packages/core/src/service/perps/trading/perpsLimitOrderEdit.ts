import { PerpsLimitOrderChangeSettlement } from './perpsChangeSettlement';
import { PerpsReviewDrift } from './perpsReviewDrift';
import { PerpsTradingError } from './perpsTradingError';
import { toPerpsTradingError } from './perpsTradingErrorMapper';
import { perpsTriggerCancelKey } from './perpsTradingModels';
import type { PerpsLimitOrderChangeReview, PerpsTriggerOrderSummary } from './perpsTradingModels';
import type { PerpsPreparedLimitOrderChange, PerpsTradingService } from './perpsTradingService';
import { settlePerpsOperation } from './perpsTradingSettle';
import type { PerpsSubmitResult } from './perpsTradingSubmit';

/**
 * The same order, at the same old price and size, whose legs of the kinds the
 * user saw cancelled are the same orders.
 */
export const stillAsReviewed = (
    shown: PerpsLimitOrderChangeReview,
    fresh: PerpsLimitOrderChangeReview,
    removedLegs: readonly PerpsTriggerOrderSummary[]
): boolean => {
    const removedKinds = new Set(removedLegs.map(leg => leg.kind));
    const freshLegs = (fresh.order.autoCloseLegs ?? []).filter(leg => removedKinds.has(leg.kind));
    const keys = (legs: readonly PerpsTriggerOrderSummary[]) =>
        legs.map(leg => `${leg.kind}:${perpsTriggerCancelKey(leg)}`).sort();
    const shownKeys = keys(removedLegs);
    const freshKeys = keys(freshLegs);
    return (
        fresh.order.orderIndex === shown.order.orderIndex &&
        PerpsLimitOrderChangeSettlement.pricesMatch(
            fresh.order.limitPrice,
            shown.order.limitPrice
        ) &&
        PerpsReviewDrift.sameAmount(shown.baseAmount, fresh.baseAmount) &&
        shownKeys.length === freshKeys.length &&
        shownKeys.every((key, i) => key === freshKeys[i])
    );
};

/** Unset once the leg is gone; otherwise the outcome that stops the edit. */
const cancelLeg = async (
    service: PerpsTradingService,
    marketId: number,
    limitOrderIndex: bigint,
    leg: PerpsTriggerOrderSummary
): Promise<PerpsSubmitResult | undefined> => {
    let prepared: PerpsPreparedLimitOrderChange;
    try {
        prepared = await service.prepareLimitOrderChange({
            kind: 'cancel',
            marketId,
            orderIndex: perpsTriggerCancelKey(leg),
            orderId: '',
            legOf: limitOrderIndex
        });
    } catch (e) {
        const error = await toPerpsTradingError(e);
        return error.kind === 'nothingToChange' ? undefined : { kind: 'failed', error };
    }
    const sent = await service.submitLimitOrderChange(prepared);
    if (sent.kind === 'failed') return sent;
    const settled = await settlePerpsOperation(service, sent.pending);
    if (settled === 'confirmed' || settled === 'partiallyFilled') return undefined;
    // The leg may still go, but the modify was not signed: say so, not "order updated".
    if (settled === 'pending') {
        return { kind: 'failed', error: new PerpsTradingError('submitUnknown') };
    }
    return { kind: 'failed', error: settled.failed };
};

/**
 * Moves a limit order's price after cancelling the TP/SL legs the new price
 * passes. The modify is planned again before any leg is touched, so an order
 * that changed since the review keeps its legs. A leg cancel that fails or
 * whose outcome is unknown stops the edit with that outcome: the modify is
 * not signed.
 */
export const submitPerpsLimitOrderEdit = async (
    service: PerpsTradingService,
    prepared: PerpsPreparedLimitOrderChange,
    removedLegs: readonly PerpsTriggerOrderSummary[]
): Promise<PerpsSubmitResult> => {
    if (removedLegs.length > 0) {
        try {
            const fresh = await service.prepareLimitOrderChange(prepared.intent);
            if (!stillAsReviewed(prepared.review, fresh.review, removedLegs)) {
                throw new PerpsTradingError('stalePreparedTransaction');
            }
        } catch (e) {
            return { kind: 'failed', error: await toPerpsTradingError(e) };
        }
        for (const leg of removedLegs) {
            const stopped = await cancelLeg(
                service,
                prepared.marketId,
                prepared.intent.orderIndex,
                leg
            );
            if (stopped) return stopped;
        }
        const result = await service.submitLimitOrderChange(prepared);
        // Filled after its legs were cancelled: a failure to report, not a quiet close.
        if (result.kind === 'failed' && result.error.kind === 'orderNotFound') {
            return { kind: 'failed', error: new PerpsTradingError('unknown') };
        }
        return result;
    }
    return service.submitLimitOrderChange(prepared);
};
