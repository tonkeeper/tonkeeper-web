import type {
    Order,
    OrderDetail,
    PositionState,
    PositionStateOrder
} from '../../../perpsApiGenerated';
import { perpsWireIndex } from '../perpsWireIndex';
import { PerpsBackendMapping, PerpsMarketMath } from './perpsBackendMapping';
import { PerpsChangeSettlement, PerpsLimitOrderChangeSettlement } from './perpsChangeSettlement';
import type {
    PerpsCountedPosition,
    PerpsPendingLimitOrderChange,
    PerpsPendingMarginChange,
    PerpsPendingSizeChange
} from './perpsTradingModels';

/** What tk-perps says became of a submitted change; `failed` carries the venue status. */
export type PerpsTkDecision =
    | 'confirmed'
    | 'partiallyFilled'
    | 'notSubmitted'
    | 'pending'
    | { readonly failed: string };

const orderFilled = 'order_filled';
const orderGone = 'order_gone';
const positionGone = 'position_gone';

const { isStateOrderCanceled, isStateOrderFilled, isStateOrderWorking } = PerpsBackendMapping;

const maxFilled = (orders: readonly PositionStateOrder[]): number =>
    orders.reduce((max, order) => Math.max(max, PerpsMarketMath.double(order.filledBase)), 0);

const fromOrders = (
    orders: readonly PositionStateOrder[],
    confirmWorking: boolean
): PerpsTkDecision => {
    if (orders.length === 0) return 'pending';
    if (orders.some(isStateOrderFilled)) return 'confirmed';
    if (confirmWorking && orders.some(isStateOrderWorking)) return 'confirmed';
    const canceled = orders.find(isStateOrderCanceled);
    return canceled ? { failed: canceled.status } : 'pending';
};

/**
 * A resting order is placed once the service reports it working under our client
 * index; the service taking its transaction is not yet the venue holding it.
 */
const open = (args: {
    state: PositionState;
    isLimit: boolean;
    expectedBaseSize?: number;
}): PerpsTkDecision => {
    const { orders } = args.state;
    if (args.isLimit) return fromOrders(orders, true);
    if (args.expectedBaseSize === undefined) return fromOrders(orders, false);
    const filled = maxFilled(orders);
    const canceled = orders.find(isStateOrderCanceled);
    if (canceled) return filled > 0 ? 'partiallyFilled' : { failed: canceled.status };
    if (filled > 0) {
        return PerpsChangeSettlement.reaches(filled, args.expectedBaseSize)
            ? 'confirmed'
            : 'partiallyFilled';
    }
    return 'pending';
};

/**
 * The position the service counted, when it is exactly what this open filled.
 * An open starts on a flat market, so any other size is a count that lags or
 * holds something else.
 */
const countedOpen = (state: PositionState): PerpsCountedPosition | undefined => {
    const position = state.open?.position;
    if (!position) return undefined;
    const size = PerpsMarketMath.double(position.size);
    const entry = PerpsMarketMath.double(position.avgEntryPrice);
    const filled = maxFilled(state.orders);
    if (
        !(size > 0) ||
        !(entry > 0) ||
        !PerpsChangeSettlement.reaches(size, filled) ||
        !PerpsChangeSettlement.reaches(filled, size)
    ) {
        return undefined;
    }
    return {
        baseSize: size,
        entryPrice: entry,
        leverage:
            position.leverage !== undefined && position.leverage > 0
                ? position.leverage
                : undefined,
        isolatedMarginUsd:
            position.marginMode === 'isolated'
                ? PerpsMarketMath.optionalDouble(position.allocatedMargin)
                : undefined
    };
};

/**
 * The service's open-order list can show a resting limit under our client index
 * before its order event reaches the position state.
 */
const limitOpen = (args: {
    heard: PerpsTkDecision;
    openOrders: readonly Order[] | undefined;
    clientOrderIndex: bigint;
}): PerpsTkDecision => {
    if (args.heard !== 'pending' || !args.openOrders) return args.heard;
    return args.openOrders.some(
        order => perpsWireIndex(order.clientOrderIndex) === args.clientOrderIndex
    )
        ? 'confirmed'
        : 'pending';
};

/**
 * Only our close order, keyed by its client index, settles a close: a position the
 * service no longer returns may be one it has not caught up with, or one that never
 * stopped being open on the venue.
 */
const close = (args: { state: PositionState; expectedBaseSize?: number }): PerpsTkDecision => {
    const { orders } = args.state;
    if (args.expectedBaseSize === undefined) return fromOrders(orders, false);
    const filled = maxFilled(orders);
    if (filled > 0) {
        return PerpsChangeSettlement.reaches(filled, args.expectedBaseSize)
            ? 'confirmed'
            : 'partiallyFilled';
    }
    const canceled = orders.find(isStateOrderCanceled);
    return canceled ? { failed: canceled.status } : 'pending';
};

/**
 * What the whole auto-close change came to, from what its own legs say and what
 * the venue holds. A leg the venue refused settles it; a leg it has said nothing
 * about does not, because a trigger order rests unheard-of until it fires, and
 * the resting book answers for the change as a whole — including the legs it was
 * meant to replace. `restingMatchesTarget` is unset when nothing could be read, and
 * then the only evidence left is legs that confirmed themselves.
 */
const autoCloseChange = (args: {
    legs: readonly PerpsTkDecision[];
    restingMatchesTarget?: boolean;
}): PerpsTkDecision => {
    const refused = args.legs.find(leg => leg !== 'confirmed' && leg !== 'pending');
    if (refused !== undefined) return refused;
    if (args.restingMatchesTarget !== undefined) {
        return args.restingMatchesTarget ? 'confirmed' : 'pending';
    }
    if (args.legs.length > 0 && args.legs.every(leg => leg === 'confirmed')) return 'confirmed';
    return 'pending';
};

const autoCloseLeg = (state: PositionState): PerpsTkDecision => fromOrders(state.orders, true);

const limitChangeFromDetail = (
    change: PerpsPendingLimitOrderChange,
    detail: OrderDetail
): PerpsTkDecision => {
    const { order } = detail;
    if (!order) return 'pending';
    switch (change.kind) {
        case 'cancel':
            if (PerpsBackendMapping.isCanceled(order) || PerpsBackendMapping.isRejected(order)) {
                return 'confirmed';
            }
            return PerpsBackendMapping.isFilled(order) ? { failed: orderFilled } : 'pending';
        case 'modify':
            if (
                PerpsLimitOrderChangeSettlement.activeOrderConfirms(
                    change,
                    PerpsMarketMath.double(order.price)
                )
            ) {
                return 'confirmed';
            }
            if (PerpsBackendMapping.isRejected(order)) {
                return { failed: order.status ?? 'rejected' };
            }
            return detail.resting ? 'pending' : { failed: orderGone };
    }
};

const limitChangeFromOrders = (args: {
    change: PerpsPendingLimitOrderChange;
    ordersReadable: boolean;
    matching?: Order;
}): PerpsTkDecision => {
    if (!args.ordersReadable) return 'pending';
    const { change, matching } = args;
    if (matching) {
        if (
            PerpsLimitOrderChangeSettlement.activeOrderConfirms(
                change,
                PerpsMarketMath.double(matching.price)
            )
        ) {
            return 'confirmed';
        }
        if (PerpsBackendMapping.isRejected(matching)) {
            return { failed: matching.status ?? 'rejected' };
        }
        return 'pending';
    }
    return change.kind === 'cancel' ? 'pending' : { failed: orderGone };
};

/** Unset when only a later position read can tell. */
const sizeChange = (args: {
    state: PositionState;
    expectedBaseDelta?: number;
}): PerpsTkDecision | undefined => {
    const { orders } = args.state;
    const filled = maxFilled(orders);
    const canceled = orders.find(isStateOrderCanceled);
    if (canceled) return filled > 0 ? 'partiallyFilled' : { failed: canceled.status };
    if (args.expectedBaseDelta !== undefined) {
        if (PerpsChangeSettlement.reaches(filled, args.expectedBaseDelta)) return 'confirmed';
        return filled > 0 ? 'partiallyFilled' : 'pending';
    }
    return orders.some(isStateOrderFilled) ? undefined : 'pending';
};

const sizeChangeFromBaseSize = (
    change: PerpsPendingSizeChange,
    currentBaseSize: number | undefined
): PerpsTkDecision => {
    if (currentBaseSize === undefined) return 'confirmed';
    return PerpsChangeSettlement.sizeMoved({
        current: currentBaseSize,
        before: change.baseSizeBefore,
        direction: change.direction,
        expectedDelta: change.expectedBaseDelta
    })
        ? 'confirmed'
        : 'pending';
};

const marginChange = (args: {
    change: PerpsPendingMarginChange;
    currentMarginUsd?: number;
    canStillLand: boolean;
}): PerpsTkDecision => {
    if (args.currentMarginUsd === undefined) return { failed: positionGone };
    const moved = PerpsChangeSettlement.marginMoved({
        current: args.currentMarginUsd,
        before: args.change.allocatedMarginBefore,
        amountUsd: args.change.amountUsd,
        direction: args.change.direction
    });
    if (moved) return 'confirmed';
    return args.canStillLand ? 'pending' : { failed: 'margin_unchanged' };
};

export const PerpsTkReconcile = {
    orderFilled,
    orderGone,
    positionGone,
    open,
    countedOpen,
    limitOpen,
    close,
    autoCloseChange,
    autoCloseLeg,
    limitChangeFromDetail,
    limitChangeFromOrders,
    sizeChange,
    sizeChangeFromBaseSize,
    marginChange
} as const;
