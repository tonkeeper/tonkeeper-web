import type {
    PerpsAutoClose,
    PerpsCancelledTrigger,
    PerpsAutoCloseChangeReview,
    PerpsCloseReview,
    PerpsMarginChangeReview,
    PerpsOpenOrderReview,
    PerpsSizeChangeReview,
    PerpsTradeSide
} from './perpsTradingModels';

/*
 * How far the market may move between the review the user confirmed and the
 * plan that is signed. A plan outside these bounds is refused as stale, so the
 * user is never charged for a trade they did not see.
 */

const TOLERANCE = 0.02;

const near = (shown: number | undefined, signed: number | undefined): boolean => {
    if (shown === undefined || signed === undefined) return shown === signed;
    if (!Number.isFinite(shown) || !Number.isFinite(signed)) return false;
    return Math.abs(signed - shown) <= Math.abs(shown) * TOLERANCE;
};

/** The same size, apart from float noise: a remainder that shrank is a different order. */
const sameAmount = (shown: number, signed: number): boolean =>
    Number.isFinite(shown) &&
    Number.isFinite(signed) &&
    Math.abs(signed - shown) <= 1e-9 * Math.max(1, Math.abs(shown));

/** How far the worst price of a reduce may move against the user. */
const REDUCE_ADVERSE_TOLERANCE = 0.005;

/**
 * The worst price of an order that reduces a position: it may move by the
 * usual tolerance in the user's favour, but by much less against them, since
 * a reduce is what users reach for when the market turns.
 */
const nearReduceWorstPrice = (
    shown: number | undefined,
    signed: number | undefined,
    positionSide: PerpsTradeSide
): boolean => {
    if (!near(shown, signed) || shown === undefined || signed === undefined) {
        return shown === signed;
    }
    // A long is reduced by selling, so a lower price is worse for it.
    const adverse = positionSide === 'long' ? shown - signed : signed - shown;
    return adverse <= Math.abs(shown) * REDUCE_ADVERSE_TOLERANCE;
};

/** A cent either way: amounts shown rounded to the cent are not a drift on their own. */
const nearUsd = (shown: number | undefined, signed: number | undefined): boolean => {
    if (shown === undefined || signed === undefined) return shown === signed;
    if (!Number.isFinite(shown) || !Number.isFinite(signed)) return false;
    return Math.abs(signed - shown) <= Math.max(Math.abs(shown) * TOLERANCE, 0.01);
};

/**
 * Within a fraction of the margin. A close pays out the margin plus the PnL, so
 * a small price move shifts the payout by the notional times that move: on a
 * high leverage position that is a large share of the margin, which a
 * tolerance on the payout itself would not catch.
 */
const nearMargin = (
    shown: number | undefined,
    signed: number | undefined,
    marginUsd: number
): boolean => {
    if (shown === undefined || signed === undefined) return shown === signed;
    if (!Number.isFinite(shown) || !Number.isFinite(signed)) return false;
    return Math.abs(signed - shown) <= Math.max(Math.abs(marginUsd) * TOLERANCE, 0.01);
};

const open = (shown: PerpsOpenOrderReview, signed: PerpsOpenOrderReview): boolean =>
    shown.setsIsolatedMargin === signed.setsIsolatedMargin &&
    near(shown.baseSize, signed.baseSize) &&
    nearUsd(shown.notionalUsd, signed.notionalUsd) &&
    near(shown.entryPrice, signed.entryPrice) &&
    near(shown.worstPrice, signed.worstPrice) &&
    near(shown.liquidationPrice, signed.liquidationPrice) &&
    nearUsd(shown.marginUsd, signed.marginUsd) &&
    nearUsd(shown.estimatedFeeUsd, signed.estimatedFeeUsd) &&
    shown.feeRatePercent === signed.feeRatePercent;

const close = (shown: PerpsCloseReview, signed: PerpsCloseReview): boolean =>
    shown.side === signed.side &&
    shown.leverage === signed.leverage &&
    nearUsd(shown.marginUsd, signed.marginUsd) &&
    sameAmount(shown.baseSize, signed.baseSize) &&
    nearUsd(shown.notionalUsd, signed.notionalUsd) &&
    nearReduceWorstPrice(shown.worstPrice, signed.worstPrice, shown.side) &&
    nearUsd(shown.estimatedFeeUsd, signed.estimatedFeeUsd) &&
    nearMargin(shown.estimatedPnlUsd, signed.estimatedPnlUsd, shown.marginUsd) &&
    nearMargin(shown.estimatedReceiveUsd, signed.estimatedReceiveUsd, shown.marginUsd) &&
    shown.feeRatePercent === signed.feeRatePercent;

/** The same orders, by cancel key: a change that names others than the user saw is not signed. */
const sameCancelled = (
    shown: readonly PerpsCancelledTrigger[] | undefined,
    signed: readonly PerpsCancelledTrigger[] | undefined
): boolean => {
    const keys = (orders: readonly PerpsCancelledTrigger[] | undefined) =>
        (orders ?? []).map(order => `${order.kind}:${order.key}`).sort();
    const a = keys(shown);
    const b = keys(signed);
    return a.length === b.length && a.every((key, i) => key === b[i]);
};

const sameDelta = (shown: PerpsSizeChangeReview, signed: PerpsSizeChangeReview): boolean => {
    const shownDelta = shown.baseSize.new - shown.baseSize.old;
    const signedDelta = signed.baseSize.new - signed.baseSize.old;
    return shown.direction === 'reduce'
        ? sameAmount(shownDelta, signedDelta)
        : near(shownDelta, signedDelta);
};

const sizeChange = (shown: PerpsSizeChangeReview, signed: PerpsSizeChangeReview): boolean =>
    shown.direction === signed.direction &&
    shown.side === signed.side &&
    shown.leverage === signed.leverage &&
    shown.closesWholePosition === signed.closesWholePosition &&
    sameCancelled(shown.cancelled, signed.cancelled) &&
    near(shown.baseSize.old, signed.baseSize.old) &&
    near(shown.baseSize.new, signed.baseSize.new) &&
    sameDelta(shown, signed) &&
    nearUsd(shown.notionalUsd.new, signed.notionalUsd.new) &&
    near(shown.entryPrice.new, signed.entryPrice.new) &&
    (shown.direction === 'reduce'
        ? nearReduceWorstPrice(shown.worstPrice, signed.worstPrice, shown.side)
        : near(shown.worstPrice, signed.worstPrice)) &&
    near(shown.liquidationPrice?.new, signed.liquidationPrice?.new) &&
    nearUsd(shown.marginDeltaUsd, signed.marginDeltaUsd) &&
    nearUsd(shown.estimatedFeeUsd, signed.estimatedFeeUsd) &&
    shown.feeRatePercent === signed.feeRatePercent;

const marginChange = (shown: PerpsMarginChangeReview, signed: PerpsMarginChangeReview): boolean =>
    shown.direction === signed.direction &&
    shown.side === signed.side &&
    shown.leverage === signed.leverage &&
    nearUsd(shown.amountUsd, signed.amountUsd) &&
    nearUsd(shown.allocatedMargin.old, signed.allocatedMargin.old) &&
    nearUsd(shown.allocatedMargin.new, signed.allocatedMargin.new) &&
    near(shown.liquidationPrice?.new, signed.liquidationPrice?.new);

const sameAutoClose = (a: PerpsAutoClose | undefined, b: PerpsAutoClose | undefined): boolean =>
    a?.takeProfit?.triggerPrice === b?.takeProfit?.triggerPrice &&
    a?.stopLoss?.triggerPrice === b?.stopLoss?.triggerPrice;

/** Trigger prices are the planner's rounded values, so the same target compares exactly. */
const autoCloseChange = (
    shown: PerpsAutoCloseChangeReview,
    signed: PerpsAutoCloseChangeReview
): boolean =>
    shown.side === signed.side &&
    sameAutoClose(shown.new, signed.new) &&
    sameCancelled(shown.cancelled, signed.cancelled);

export const PerpsReviewDrift = {
    near,
    sameAmount,
    sameCancelled,
    open,
    close,
    sizeChange,
    marginChange,
    autoCloseChange
} as const;
