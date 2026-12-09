import type { PerpsPendingAutoCloseChange } from './perpsAutoCloseChange';
import type { PerpsStepState } from './perpsExecutionRelay';
import type {
    PerpsAutoClose,
    PerpsPendingLimitOrderChange,
    PerpsPendingMarginChange,
    PerpsPendingOrderRef,
    PerpsPendingSizeChange,
    PerpsTradeSide,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';

/**
 * One signed step as the journal keeps it. The signed payload is kept apart
 * from the order refs so that a reload before the send can resume the exact
 * transaction.
 */
export interface PerpsPendingSignedStep {
    readonly stepId: string;
    readonly attemptId: string;
    readonly nonce: bigint;
    readonly transactionExpiryUnixMs: number;
    readonly txType: number;
    readonly txInfo: string;
    readonly txHash: string;
    readonly state: PerpsStepState;
}

/** An auto-close leg set by ROI, to be moved once the entry it follows has filled. */
export interface PerpsPendingAutoCloseRebase {
    readonly parentOperationId: string;
    readonly parentClientOrderIndex: bigint;
    readonly originalTriggerPrice: number;
    readonly roiPercent: number;
    readonly leverage: number;
    /** The position size before an add; unset for an open. */
    readonly positionBaseBefore?: number;
    /** When the entry operation left the journal: the settle window runs from here. */
    readonly entrySettledAtMillis?: number;
    readonly targetPrice?: number;
}

export type PerpsPendingPayload =
    | { readonly kind: 'open'; readonly limitPrice?: number; readonly autoClose?: PerpsAutoClose }
    | { readonly kind: 'close' }
    | {
          readonly kind: 'sizeChange';
          readonly change: PerpsPendingSizeChange;
          readonly autoClose?: PerpsPendingAutoCloseChange;
      }
    | { readonly kind: 'marginChange'; readonly change: PerpsPendingMarginChange }
    | { readonly kind: 'autoCloseChange'; readonly change: PerpsPendingAutoCloseChange }
    | { readonly kind: 'limitOrderChange'; readonly change: PerpsPendingLimitOrderChange }
    | { readonly kind: 'autoCloseRebase'; readonly rebase: PerpsPendingAutoCloseRebase };

export const PERPS_PENDING_PAYLOAD_KINDS: readonly PerpsPendingPayload['kind'][] = [
    'open',
    'close',
    'sizeChange',
    'marginChange',
    'autoCloseChange',
    'limitOrderChange',
    'autoCloseRebase'
];

/** One operation from the moment before its first signature until the venue settles it. */
export interface PerpsPendingTradingAction {
    readonly operationId: string;
    readonly createdAtMillis: number;
    readonly walletId: string;
    readonly marketId: number;
    readonly side: PerpsTradeSide;
    readonly payload: PerpsPendingPayload;
    /**
     * When the last order this operation can place stops resting. Unset for an
     * operation that leaves nothing behind.
     */
    readonly expiresAtMillis?: number;
    /** Expected base amount for a market open, or the position amount before a close. */
    readonly expectedBaseSize?: number;
    readonly positionBaseSizeBefore?: number;
    readonly orderRefs?: readonly PerpsPendingOrderRef[];
    readonly signedSteps?: readonly PerpsPendingSignedStep[];
}

/**
 * A margin move settles or fails at once; every other operation can place,
 * replace or cancel an order that outlives the submission.
 */
export const leavesRestingOrder = (payload: PerpsPendingPayload): boolean =>
    payload.kind !== 'marginChange';

/** Only an order against the position itself can be duplicated by another order on the market. */
export const placesPositionOrder = (payload: PerpsPendingPayload): boolean =>
    payload.kind === 'open' || payload.kind === 'close' || payload.kind === 'sizeChange';

export const positionOrderRef = (
    pending: PerpsPendingTradingAction
): PerpsPendingOrderRef | undefined =>
    pending.orderRefs?.find(
        ref => ref.role === 'parent' || ref.role === 'close' || ref.role === 'add'
    );

export const triggerOrderRefs = (pending: PerpsPendingTradingAction): PerpsPendingOrderRef[] =>
    (pending.orderRefs ?? []).filter(ref => ref.role === 'takeProfit' || ref.role === 'stopLoss');

/**
 * Work the wallet does on its own, after an entry fills or a change was cut
 * short: it is left out of the pending activity, and its settlement is not
 * announced.
 */
export const isBackgroundCorrection = (pending: PerpsPendingTradingAction): boolean =>
    pending.payload.kind === 'autoCloseRebase' ||
    (pending.payload.kind === 'autoCloseChange' && pending.payload.change.correctsEntry === true);

export const hasOnlyAcceptedSignedSteps = (pending: PerpsPendingTradingAction): boolean => {
    const steps = pending.signedSteps ?? [];
    return steps.length > 0 && steps.every(step => step.state === 'accepted');
};

export const hasSentSteps = (pending: PerpsPendingTradingAction): boolean =>
    (pending.signedSteps ?? []).some(step => step.state !== 'signed');

/** Covers the gap between the venue's clock and the one the expiry was checked against. */
export const SIGNED_EXPIRY_MARGIN_MS = 60_000;

/**
 * Whether a payload this operation signed can still reach the venue. Past
 * every step's expiry plus a small margin the venue refuses the transaction
 * itself.
 */
export const canStillLand = (pending: PerpsPendingTradingAction, now: number): boolean =>
    (pending.signedSteps ?? []).some(
        step => now <= step.transactionExpiryUnixMs + SIGNED_EXPIRY_MARGIN_MS
    );

/**
 * Whether this unfinished operation can still collide with a new order on its
 * market: it places a position order and the transaction that would place it
 * has not expired. An order already on the book is not held against the
 * market past that point; reconciliation reads it from the venue.
 */
export const blocksPositionOrders = (pending: PerpsPendingTradingAction, now: number): boolean =>
    placesPositionOrder(pending.payload) && canStillLand(pending, now);

/** What a resting limit open was placed with; the venue reports only what remains of it. */
export interface PerpsLimitPlacement {
    readonly marketId: number;
    readonly clientOrderIndex: bigint;
    readonly marginUsd: number;
    readonly leverage: number;
    readonly baseSize: number;
    readonly expiresAtMillis: number;
}

export const limitPlacementKey = (marketId: number, clientOrderIndex: bigint): string =>
    `${marketId}:${clientOrderIndex}`;

/** The margin still committed to what remains of the order, in whole cents. */
export const limitPlacementMarginUsd = (
    placement: PerpsLimitPlacement,
    remainingBaseSize: number
): number => {
    if (!(placement.baseSize > 0)) return placement.marginUsd;
    const share = Math.min(remainingBaseSize / placement.baseSize, 1);
    return Math.round(placement.marginUsd * share * 100) / 100;
};

/** One TP/SL order this device signed and saw resting on the venue. */
export interface PerpsConfirmedAutoCloseLeg {
    readonly marketId: number;
    readonly kind: 'takeProfit' | 'stopLoss';
    readonly clientOrderIndex: bigint;
    readonly triggerPrice: number;
    readonly confirmedAtMillis: number;
}

export const confirmedLegKey = (clientOrderIndex: bigint, triggerPrice: number): string =>
    `${clientOrderIndex}:${triggerPrice}`;

const sameTrigger = (a: number, b: number): boolean =>
    Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-6);

/**
 * The TP/SL a renewal may sign again: what the venue holds on a market, if
 * every resting order carries a client index and a record of this device
 * names that index at that trigger price. An order without a client index, or
 * one of a position this device never signed for, yields nothing.
 */
export const signedAutoCloseOf = (
    legs: readonly PerpsConfirmedAutoCloseLeg[],
    marketId: number,
    resting: readonly PerpsTriggerOrderSummary[]
): PerpsAutoClose | undefined => {
    if (resting.length === 0) return undefined;
    const signed: { takeProfit?: { triggerPrice: number }; stopLoss?: { triggerPrice: number } } =
        {};
    for (const order of resting) {
        if (order.clientOrderIndex <= 0n) return undefined;
        const record = legs.find(
            leg =>
                leg.marketId === marketId &&
                leg.kind === order.kind &&
                leg.clientOrderIndex === order.clientOrderIndex &&
                sameTrigger(leg.triggerPrice, order.triggerPrice)
        );
        if (!record) return undefined;
        signed[order.kind] = { triggerPrice: record.triggerPrice };
    }
    return signed;
};
