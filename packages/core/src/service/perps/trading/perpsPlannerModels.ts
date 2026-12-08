import type { PerpsScope } from '@tonkeeper/chainkit';

import type { PerpsLimitOrderSummary } from './perpsTradingModels';

/*
 * Readable twins of chain-kit's planner inputs. The JS SDK builds these
 * classes from constructor arguments and exposes none of their fields, so
 * the host keeps its own copy to read and converts it with `perpsPlannerSdk`
 * right before a planner call. Amounts, prices, indices and times are exact
 * int64 as bigint; enum-like strings are the Kotlin entry names the SDK parses.
 */

export type PerpsSide = 'Long' | 'Short';

export type PerpsOrderCategory = 'Open' | 'Close' | 'TakeProfit' | 'StopLoss' | 'Liquidation';

export type PerpsRestingOrderType =
    | 'Limit'
    | 'Market'
    | 'StopLoss'
    | 'StopLossLimit'
    | 'TakeProfit'
    | 'TakeProfitLimit'
    | 'Twap'
    | 'TwapSub'
    | 'Liquidation';

export type PerpsRestingOrderStatus = 'InProgress' | 'Pending' | 'Open' | 'Filled' | 'Canceled';

export type PerpsOrderRole = 'Parent' | 'TakeProfit' | 'StopLoss' | 'Close' | 'Add';

export type PerpsOrderKind = 'Market' | 'Limit';

/** `priceDecimals + baseDecimals === quoteDecimals`. */
export interface PerpsScale {
    readonly priceDecimals: number;
    readonly baseDecimals: number;
    readonly quoteDecimals: number;
}

export interface PerpsFeeRates {
    readonly takerFeePpm: bigint;
    readonly makerFeePpm: bigint;
}

export interface PerpsIntegratorFees {
    readonly accountIndex: bigint;
    readonly open: PerpsFeeRates;
    readonly close: PerpsFeeRates;
    readonly takeProfit: PerpsFeeRates;
    readonly stopLoss: PerpsFeeRates;
}

export interface PerpsFreshness {
    readonly receivedAtUnixMs: bigint;
    readonly sourceUpdatedAtUnixMs?: bigint;
}

export interface PerpsFreshnessPolicy {
    readonly maxRulesAgeUnixMs: bigint;
    readonly maxAccountSnapshotAgeUnixMs: bigint;
    readonly maxMarketSnapshotAgeUnixMs: bigint;
    readonly maxMarkAgeUnixMs: bigint;
    readonly maxTriggerMarkAgeUnixMs: bigint;
    readonly maxFutureSkewUnixMs: bigint;
    readonly planLifetimeUnixMs: bigint;
}

export interface PerpsMarketRules {
    readonly scopeEnvironment: string;
    readonly marketId: bigint;
    readonly quoteAsset: string;
    readonly tradingStatus: string;
    readonly scale: PerpsScale;
    readonly priceTick: bigint;
    readonly baseStep: bigint;
    readonly minBaseAmount: bigint;
    readonly maxBaseAmount?: bigint;
    readonly minNotionalQuote?: bigint;
    readonly maxNotionalQuote?: bigint;
    readonly makerFeePpm: bigint;
    readonly takerFeePpm: bigint;
    readonly minInitialMarginBps: number;
    readonly maxInitialMarginBps: number;
    readonly maintenanceMarginBps: number;
    readonly closeoutMarginBps?: number;
    readonly priceSlippagePpm: bigint;
    readonly tpslPriceSlippagePpm: bigint;
    readonly tpslBufferPpm: bigint;
    readonly minAdjustMarginQuote: bigint;
    readonly removeMarginBufferPpm: bigint;
    readonly minRemoveMarginBufferQuote: bigint;
    readonly integrator: PerpsIntegratorFees;
    readonly freshness: PerpsFreshness;
}

export interface PerpsMarkPrice {
    readonly price: bigint;
    readonly observedAtUnixMs: bigint;
}

export interface PerpsBookLevel {
    readonly price: bigint;
    readonly baseAmount: bigint;
}

/** `side` is the order's direction: `Long` carries asks, `Short` bids. */
export interface PerpsBookSlice {
    readonly side: PerpsSide;
    readonly levels: readonly PerpsBookLevel[];
    readonly truncatedAtCoverage: boolean;
    readonly requestedCoverageQuote: bigint;
    readonly requestedCoverageBaseAmount?: bigint;
}

export interface PerpetualMarketSnapshot {
    readonly snapshotId: string;
    readonly marketId: bigint;
    readonly environment: string;
    readonly receivedAtUnixMs: bigint;
    readonly sourceUpdatedAtUnixMs?: bigint;
    readonly book?: PerpsBookSlice;
    readonly mark?: PerpsMarkPrice;
}

export interface PerpsPositionPresent {
    readonly kind: 'Present';
    readonly positionId: string;
    readonly side: PerpsSide;
    readonly baseAmount: bigint;
    readonly entryPrice: bigint;
    readonly allocatedMarginQuote: bigint;
    readonly liquidationPrice?: bigint;
}

export type PerpsPositionState = { readonly kind: 'KnownFlat' } | PerpsPositionPresent;

/** `mode` is Lighter's margin mode, see `LighterConstants`. */
export type PerpsMarginSettings =
    | { readonly kind: 'Unknown' }
    | { readonly kind: 'Known'; readonly mode: number; readonly initialMarginBps: number };

export interface PerpsRestingOrder {
    readonly orderIndex: bigint;
    readonly clientOrderIndex?: bigint;
    readonly side: PerpsSide;
    readonly category: PerpsOrderCategory;
    readonly orderType: PerpsRestingOrderType;
    readonly status: PerpsRestingOrderStatus;
    readonly reduceOnly: boolean;
    readonly positionTied: boolean;
    readonly remainingBaseAmount: bigint;
    readonly limitPrice?: bigint;
    readonly triggerPrice?: bigint;
    readonly expiryUnixMs?: bigint;
}

/** A set `incompleteReason` marks the read incomplete. */
export interface PerpetualAccountSnapshot {
    readonly scope: PerpsScope;
    readonly marketId: bigint;
    readonly freshness: PerpsFreshness;
    readonly incompleteReason?: string;
    readonly openEnabled: boolean;
    readonly availableBalanceQuote: bigint;
    readonly position: PerpsPositionState;
    readonly restingOrders: readonly PerpsRestingOrder[];
    readonly marginSettings: PerpsMarginSettings;
}

export type PerpsOrderSpec =
    | {
          readonly kind: 'Market';
          readonly maxSlippagePpm?: bigint;
          readonly slippageUtilizationPpm: bigint;
          readonly marginSafetyBufferPpm: bigint;
      }
    | {
          readonly kind: 'Limit';
          readonly limitPrice: bigint;
          readonly postOnly: boolean;
          readonly orderExpiryUnixMs: bigint;
      };

export interface PerpsAutoCloseLeg {
    readonly triggerPrice: bigint;
    readonly maxSlippagePpm?: bigint;
    readonly expiryUnixMs: bigint;
    readonly clientOrderIndex: bigint;
}

/** A replaced order index without its leg cancels that protection and puts nothing back. */
export interface PerpsAutoCloseSpec {
    readonly takeProfit?: PerpsAutoCloseLeg;
    readonly stopLoss?: PerpsAutoCloseLeg;
    readonly replacedTakeProfitOrderIndex?: bigint;
    readonly replacedStopLossOrderIndex?: bigint;
}

interface PerpsIntentBase {
    readonly operationId: string;
    readonly scope: PerpsScope;
    readonly marketId: bigint;
}

export interface PerpsOpenIntent extends PerpsIntentBase {
    readonly kind: 'Open';
    readonly side: PerpsSide;
    readonly marginBudgetQuote: bigint;
    readonly initialMarginBps: number;
    readonly clientOrderIndex: bigint;
    readonly order: PerpsOrderSpec;
    readonly autoClose?: PerpsAutoCloseSpec;
}

export interface PerpsAddIntent extends Omit<PerpsOpenIntent, 'kind'> {
    readonly kind: 'Add';
    readonly positionId: string;
}

/** An unset `baseAmount` closes the whole `positionBaseAmount`. */
export interface PerpsCloseIntent extends PerpsIntentBase {
    readonly kind: 'Close';
    readonly positionId: string;
    readonly side: PerpsSide;
    readonly positionBaseAmount: bigint;
    readonly baseAmount?: bigint;
    readonly maxSlippagePpm?: bigint;
    readonly clientOrderIndex: bigint;
    readonly autoClose?: PerpsAutoCloseSpec;
}

export interface PerpsAutoCloseIntent extends PerpsIntentBase {
    readonly kind: 'AutoClose';
    readonly positionId: string;
    readonly side: PerpsSide;
    readonly autoClose?: PerpsAutoCloseSpec;
}

export interface PerpsMarginIntent extends PerpsIntentBase {
    readonly kind: 'Margin';
    readonly positionId: string;
    readonly amountQuote: bigint;
    readonly addToPosition: boolean;
}

export interface PerpsOrderCancelIntent extends PerpsIntentBase {
    readonly kind: 'OrderCancel';
    readonly orderIndex: bigint;
}

export interface PerpsOrderModifyIntent extends PerpsIntentBase {
    readonly kind: 'OrderModify';
    readonly orderIndex: bigint;
    readonly baseAmount: bigint;
    readonly price: bigint;
    readonly triggerPrice?: bigint;
}

export type PerpsTradeIntent =
    | PerpsOpenIntent
    | PerpsAddIntent
    | PerpsCloseIntent
    | PerpsAutoCloseIntent
    | PerpsMarginIntent
    | PerpsOrderCancelIntent
    | PerpsOrderModifyIntent;

/** One market as read for planning: the rules, the account and what the screen showed. */
export interface PerpsMarketContext {
    readonly walletId: string;
    readonly scope: PerpsScope;
    readonly rules: PerpsMarketRules;
    /** Lighter's own taker fee for this account's tier; unset when the integrator read has none. */
    readonly venueTakerFeePpm?: bigint;
    readonly accountSnapshot: PerpetualAccountSnapshot;
    readonly marketSnapshot?: PerpetualMarketSnapshot;
    readonly symbol?: string;
    readonly leverage?: number;
    readonly entryPrice?: number;
    readonly limitOrders: readonly PerpsLimitOrderSummary[];
    readonly mark?: PerpsMarkPrice;
    readonly nowUnixMs: bigint;
}
