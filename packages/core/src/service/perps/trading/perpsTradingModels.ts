/*
 * What the trading screens show and the pending journal keeps, in screen
 * units: USD, prices and sizes as plain numbers. Order indices stay exact
 * bigint because they go back to the planner as cancel and replace keys.
 */

export type PerpsTradeSide = 'long' | 'short';

export type PerpsLiquidationUnavailableReason =
    | 'flatPosition'
    | 'missingMark'
    | 'missingCollateral'
    | 'missingMaintenanceFraction'
    | 'zeroDenominator'
    | 'negativePrice'
    | 'unknown';

export interface PerpsAutoCloseTrigger {
    readonly triggerPrice: number;
}

export interface PerpsAutoClose {
    readonly takeProfit?: PerpsAutoCloseTrigger;
    readonly stopLoss?: PerpsAutoCloseTrigger;
}

export interface PerpsValueChange {
    readonly old: number;
    readonly new: number;
}

export interface PerpsOpenOrderReview {
    readonly symbol: string;
    readonly marginUsd: number;
    readonly entryPrice?: number;
    readonly liquidationPrice?: number;
    readonly notionalUsd: number;
    readonly baseSize: number;
    readonly estimatedFeeUsd?: number;
    readonly feeRatePercent?: number;
    readonly liquidationUnavailableReason?: PerpsLiquidationUnavailableReason;
    /** The open is preceded by a leverage update that puts the market in isolated margin. */
    readonly setsIsolatedMargin: boolean;
    /** The price past which the order does not fill. */
    readonly worstPrice?: number;
}

export interface PerpsCloseReview {
    readonly symbol: string;
    /** Side of the position being closed, not the closing order's side. */
    readonly side: PerpsTradeSide;
    readonly leverage?: number;
    readonly marginUsd: number;
    readonly notionalUsd: number;
    readonly baseSize: number;
    readonly estimatedFeeUsd?: number;
    readonly feeRatePercent?: number;
    readonly estimatedPnlUsd?: number;
    readonly estimatedReceiveUsd?: number;
    /** The price past which the order does not fill. */
    readonly worstPrice?: number;
}

export type PerpsSizeChangeDirection = 'add' | 'reduce';

export interface PerpsSizeChangeReview {
    readonly symbol: string;
    readonly direction: PerpsSizeChangeDirection;
    /** Side of the position being resized, not the resizing order's side. */
    readonly side: PerpsTradeSide;
    readonly leverage?: number;
    readonly marginDeltaUsd: number;
    readonly entryPrice: PerpsValueChange;
    readonly notionalUsd: PerpsValueChange;
    readonly baseSize: PerpsValueChange;
    readonly liquidationPrice?: PerpsValueChange;
    readonly liquidationUnavailableReason?: PerpsLiquidationUnavailableReason;
    readonly estimatedFeeUsd?: number;
    readonly feeRatePercent?: number;
    readonly closesWholePosition: boolean;
    /** The price past which the order does not fill. */
    readonly worstPrice?: number;
    /** The TP/SL orders this change cancels first. */
    readonly cancelled?: readonly PerpsCancelledTrigger[];
}

export type PerpsMarginChangeDirection = 'add' | 'reduce';

export interface PerpsMarginChangeLimits {
    readonly minUsd: number;
    readonly maxAddUsd: number;
    readonly maxReduceUsd: number;
}

export interface PerpsSizeChangeLimits {
    readonly maxAddUsd: number;
    readonly minReduceUsd?: number;
    readonly maxReduceUsd?: number;
    /** The margin the venue holds on the position: a reduce closes the share of it the amount is. */
    readonly allocatedMarginUsd: number;
}

export interface PerpsMarginChangeReview {
    readonly symbol: string;
    readonly direction: PerpsMarginChangeDirection;
    /** Side of the position whose margin changes; no order is placed. */
    readonly side: PerpsTradeSide;
    readonly leverage?: number;
    readonly amountUsd: number;
    readonly allocatedMargin: PerpsValueChange;
    readonly liquidationPrice?: PerpsValueChange;
    readonly liquidationUnavailableReason?: PerpsLiquidationUnavailableReason;
    readonly isImmediateRisk: boolean;
}

export interface PerpsAutoCloseChangeReview {
    /** Side of the position the legs protect, not the trigger orders' side. */
    readonly side: PerpsTradeSide;
    /**
     * Unset when the change clears the legs. Trigger prices are the planner's
     * rounded values, so reconciling compares against what the venue stores.
     */
    readonly new?: PerpsAutoClose;
    /** The TP/SL orders this change cancels before it places `new`. */
    readonly cancelled?: readonly PerpsCancelledTrigger[];
}

export type PerpsPendingOrderRole = 'parent' | 'takeProfit' | 'stopLoss' | 'close' | 'add';

export interface PerpsPendingOrderRef {
    readonly role: PerpsPendingOrderRole;
    readonly clientOrderIndex: bigint;
}

export type PerpsTriggerOrderKind = 'takeProfit' | 'stopLoss';

export interface PerpsTriggerOrderSummary {
    readonly orderIndex: bigint;
    /** Assigned at creation; zero when the venue reports none. */
    readonly clientOrderIndex: bigint;
    readonly kind: PerpsTriggerOrderKind;
    readonly side: PerpsTradeSide;
    readonly triggerPrice: number;
    readonly baseAmount: number;
    /** Zero when the venue reports no expiry. */
    readonly expiresAtSeconds: number;
    readonly projectedROIPercent?: number;
}

/**
 * The identity to cancel a trigger by. A position-tied trigger reads back
 * under a composite order index that cancels nothing, so its client index
 * wins; one created without a client index has only the venue index.
 */
export const perpsTriggerCancelKey = (order: PerpsTriggerOrderSummary): bigint =>
    order.clientOrderIndex > 0n ? order.clientOrderIndex : order.orderIndex;

/** A TP/SL order a change cancels, as the venue held it when the change was planned. */
export interface PerpsCancelledTrigger {
    readonly kind: PerpsTriggerOrderKind;
    readonly triggerPrice: number;
    readonly baseAmount: number;
    /** The identity the cancel names: `perpsTriggerCancelKey` of the order. */
    readonly key: bigint;
}

export const perpsCancelledTrigger = (order: PerpsTriggerOrderSummary): PerpsCancelledTrigger => ({
    kind: order.kind,
    triggerPrice: order.triggerPrice,
    baseAmount: order.baseAmount,
    key: perpsTriggerCancelKey(order)
});

export interface PerpsLimitOrderSummary {
    readonly id: string;
    readonly orderIndex: bigint;
    readonly clientOrderIndex: bigint;
    readonly side: PerpsTradeSide;
    readonly limitPrice: number;
    readonly remainingBaseAmount: number;
    readonly filledBaseAmount: number;
    readonly expiresAtSeconds: number;
    readonly isBelowMarketMinimum: boolean;
    /** The TP/SL placed with the order: they wait for it to fill, then protect the position. */
    readonly autoCloseLegs?: readonly PerpsTriggerOrderSummary[];
}

export interface PerpsPortfolioOrder {
    readonly marketId: number;
    readonly symbol: string;
    readonly order: PerpsLimitOrderSummary;
    readonly marginUsd?: number;
    readonly leverage?: number;
}

export interface PerpsTradingFlags {
    readonly openEnabled?: boolean;
    readonly closeEnabled?: boolean;
    readonly cancelEnabled?: boolean;
    readonly addMarginEnabled?: boolean;
    readonly removeMarginEnabled?: boolean;
    readonly autoCloseEnabled?: boolean;
}

export interface PerpsPositionSummary {
    readonly positionId: string;
    readonly marketId: number;
    readonly symbol: string;
    readonly side: PerpsTradeSide;
    readonly baseSize: number;
    readonly notionalUsd: number;
    readonly marginUsd: number;
    readonly equityUsd: number;
    readonly leverage?: number;
    readonly roiPercent?: number;
    readonly entryPrice: number;
    readonly liquidationPrice: number;
    readonly unrealizedPnlUsd: number;
    readonly realizedPnlUsd: number;
    readonly fundingPaidUsd?: number;
    readonly liquidationDistancePercent?: number;
    readonly markPrice?: number;
}

export interface PerpsAccountSnapshot {
    readonly availableBalance: string;
    readonly collateral: string;
    readonly equity: string;
    readonly transferableBalance?: string;
    readonly positions: readonly PerpsPositionSummary[];
    readonly openOrders: readonly PerpsPortfolioOrder[];
}

/** The position tk-perps counted from its own fills, read with an open's state. */
export interface PerpsCountedPosition {
    readonly baseSize: number;
    readonly entryPrice: number;
    readonly leverage?: number;
    readonly isolatedMarginUsd?: number;
    readonly markPrice?: number;
}

export type PerpsLimitOrderChangeKind = 'cancel' | 'modify';

export interface PerpsLimitOrderChangeReview {
    readonly order: PerpsLimitOrderSummary;
    readonly kind: PerpsLimitOrderChangeKind;
    /** The new price as the planner rounded it; unset on a cancel. */
    readonly limitPrice?: number;
    /** The size the change signs, read from the venue's order right before planning. */
    readonly baseAmount: number;
}

export interface PerpsPendingLimitOrderChange {
    readonly orderIndex: bigint;
    readonly kind: PerpsLimitOrderChangeKind;
    readonly limitPrice?: number;
    readonly orderId?: string;
}

export interface PerpsPendingSizeChange {
    readonly direction: PerpsSizeChangeDirection;
    readonly baseSizeBefore: number;
    readonly expectedBaseDelta?: number;
}

export interface PerpsPendingMarginChange {
    readonly direction: PerpsMarginChangeDirection;
    readonly allocatedMarginBefore: number;
    readonly amountUsd: number;
}
