import type { PerpsAutoCloseLeg, PerpsAutoCloseSpec } from './perpsPlannerModels';
import { PerpsTradingError } from './perpsTradingError';
import { perpsCancelledTrigger, perpsTriggerCancelKey } from './perpsTradingModels';
import type {
    PerpsAutoClose,
    PerpsAutoCloseTrigger,
    PerpsCancelledTrigger,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';

export const isAutoCloseEmpty = (autoClose: PerpsAutoClose | undefined): boolean =>
    !autoClose?.takeProfit && !autoClose?.stopLoss;

/** What the user asked of the auto-close legs, against what the venue holds. */
export type PerpsAutoCloseUpdate =
    | { readonly kind: 'unchanged' }
    | { readonly kind: 'clear' }
    | { readonly kind: 'replace'; readonly autoClose: PerpsAutoClose };

const sameTrigger = (a?: PerpsAutoCloseTrigger, b?: PerpsAutoCloseTrigger) =>
    a?.triggerPrice === b?.triggerPrice;

export const perpsAutoCloseUpdate = (
    desired: PerpsAutoClose | undefined,
    resting: PerpsAutoClose | undefined
): PerpsAutoCloseUpdate => {
    const wanted = isAutoCloseEmpty(desired) ? undefined : desired;
    const held = isAutoCloseEmpty(resting) ? undefined : resting;
    if (
        sameTrigger(wanted?.takeProfit, held?.takeProfit) &&
        sameTrigger(wanted?.stopLoss, held?.stopLoss)
    ) {
        return { kind: 'unchanged' };
    }
    return wanted ? { kind: 'replace', autoClose: wanted } : { kind: 'clear' };
};

/** A replace that asks for no leg is a clear. */
export const normalizedAutoCloseUpdate = (update: PerpsAutoCloseUpdate): PerpsAutoCloseUpdate =>
    update.kind === 'replace' && isAutoCloseEmpty(update.autoClose) ? { kind: 'clear' } : update;

/** The first take-profit and stop-loss legs of a market's trigger orders; unset when there are none. */
export const autoCloseFromTriggerOrders = (
    orders: readonly PerpsTriggerOrderSummary[]
): PerpsAutoClose | undefined => {
    const takeProfit = orders.find(order => order.kind === 'takeProfit');
    const stopLoss = orders.find(order => order.kind === 'stopLoss');
    if (!takeProfit && !stopLoss) return undefined;
    return {
        takeProfit: takeProfit && { triggerPrice: takeProfit.triggerPrice },
        stopLoss: stopLoss && { triggerPrice: stopLoss.triggerPrice }
    };
};

/** Unset `target` clears; trigger prices are the planner's rounded values. */
export interface PerpsPendingAutoCloseChange {
    readonly target?: PerpsAutoClose;
    readonly restingOrderIndexes: readonly bigint[];
    /** Signed in the background to move ROI legs to the actual entry. */
    readonly correctsEntry?: boolean;
}

/**
 * Cancel keys of the legs a change supersedes, kept by role: the SDK intent has
 * a slot per role and rejects a stop-loss offered as the replaced take-profit.
 */
export interface PerpsAutoCloseStaleLegs {
    readonly takeProfit?: bigint;
    readonly stopLoss?: bigint;
}

export const staleLegIndexes = (stale: PerpsAutoCloseStaleLegs): bigint[] =>
    [
        ...new Set([stale.takeProfit, stale.stopLoss].filter((v): v is bigint => v !== undefined))
    ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

export type PerpsAutoCloseTxPlan =
    | {
          readonly kind: 'replace';
          readonly target: PerpsAutoClose;
          readonly stale: PerpsAutoCloseStaleLegs;
          readonly cancelled: readonly PerpsCancelledTrigger[];
      }
    | {
          readonly kind: 'clear';
          readonly stale: PerpsAutoCloseStaleLegs;
          readonly cancelled: readonly PerpsCancelledTrigger[];
      }
    | { readonly kind: 'noChange' };

/**
 * An auto-close change as the SDK intent takes it, plus what the journal needs
 * to confirm it afterwards. An unset `pending` means the change asked for
 * nothing the venue does not already hold.
 */
export interface PerpsAutoCloseLegs {
    readonly takeProfit?: PerpsAutoCloseLeg;
    readonly stopLoss?: PerpsAutoCloseLeg;
    readonly replacedTakeProfit?: bigint;
    readonly replacedStopLoss?: bigint;
    /** The orders the replaced keys name, for the review to show. */
    readonly cancelled?: readonly PerpsCancelledTrigger[];
    readonly target?: PerpsAutoClose;
    readonly pending?: PerpsPendingAutoCloseChange;
}

export const autoCloseLegsSpec = (legs: PerpsAutoCloseLegs): PerpsAutoCloseSpec | undefined => {
    if (
        !legs.takeProfit &&
        !legs.stopLoss &&
        legs.replacedTakeProfit === undefined &&
        legs.replacedStopLoss === undefined
    ) {
        return undefined;
    }
    return {
        takeProfit: legs.takeProfit,
        stopLoss: legs.stopLoss,
        replacedTakeProfitOrderIndex: legs.replacedTakeProfit,
        replacedStopLossOrderIndex: legs.replacedStopLoss
    };
};

const legMatches = (
    expected: PerpsAutoCloseTrigger | undefined,
    legs: readonly PerpsTriggerOrderSummary[]
): boolean => {
    if (!expected) return legs.length === 0;
    if (legs.length !== 1) return false;
    return (
        Math.abs(legs[0].triggerPrice - expected.triggerPrice) <=
        Math.max(1e-9, expected.triggerPrice * 1e-6)
    );
};

const matches = (target: PerpsAutoClose, resting: readonly PerpsTriggerOrderSummary[]): boolean =>
    legMatches(
        target.takeProfit,
        resting.filter(order => order.kind === 'takeProfit')
    ) &&
    legMatches(
        target.stopLoss,
        resting.filter(order => order.kind === 'stopLoss')
    );

/**
 * What a change does to the resting legs. Without `renewsExpiry` a target the
 * venue already holds changes nothing; with it, only such a target is placed
 * again, to push its expiry out. The SDK intent has one place per kind for an
 * order to cancel, so two orders of one kind are refused, naming both, unless
 * `firstOfKind` lets an unattended change take the first.
 */
const plan = (
    target: PerpsAutoClose,
    resting: readonly PerpsTriggerOrderSummary[],
    renewsExpiry = false,
    firstOfKind = false
): PerpsAutoCloseTxPlan => {
    if (matches(target, resting) !== renewsExpiry) return { kind: 'noChange' };
    const leg = (kind: PerpsTriggerOrderSummary['kind']) => {
        const orders = resting.filter(o => o.kind === kind);
        if (orders.length > 1 && !firstOfKind) {
            throw new PerpsTradingError(
                'duplicateTriggerOrders',
                kind,
                undefined,
                orders.map(perpsCancelledTrigger)
            );
        }
        return orders[0];
    };
    const takeProfit = leg('takeProfit');
    const stopLoss = leg('stopLoss');
    const stale = {
        takeProfit: takeProfit && perpsTriggerCancelKey(takeProfit),
        stopLoss: stopLoss && perpsTriggerCancelKey(stopLoss)
    };
    const cancelled = [takeProfit, stopLoss].flatMap(order =>
        order ? [perpsCancelledTrigger(order)] : []
    );
    return isAutoCloseEmpty(target)
        ? { kind: 'clear', stale, cancelled }
        : { kind: 'replace', target, stale, cancelled };
};

export const PerpsAutoCloseChangePlanner = { plan, matches } as const;
