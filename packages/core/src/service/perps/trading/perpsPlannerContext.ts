import type { PerpsScope } from '@tonkeeper/chainkit';

import type {
    Order,
    OrderCategory,
    OrderStatus,
    OrderType,
    Position,
    PositionAutoClose,
    PositionAutoCloseLeg,
    PositionSide,
    TradingScreen
} from '../../../perpsApiGenerated';
import BigNumber from 'bignumber.js';
import { requirePerpsWireIndex } from '../perpsWireIndex';
import { PerpsBackendMapping } from './perpsBackendMapping';
import type {
    PerpetualAccountSnapshot,
    PerpsMarginSettings,
    PerpsMarketRules,
    PerpsOrderCategory,
    PerpsPositionState,
    PerpsRestingOrder,
    PerpsRestingOrderStatus,
    PerpsRestingOrderType,
    PerpsSide
} from './perpsPlannerModels';
import { PerpsTradingError } from './perpsTradingError';
import { LighterConstants, initialMarginBps, positionId, side } from './perpsPlannerRules';
import { parseOptional, parseRequired, toInt64, unixMs } from './perpsScaled';

export const context = (args: {
    scope: PerpsScope;
    marketId: bigint;
    screen: TradingScreen;
    rules: PerpsMarketRules;
    receivedAtUnixMs: bigint;
    restingOrders: readonly PerpsRestingOrder[];
    ordersKnown: boolean;
}): PerpetualAccountSnapshot => {
    const { screen, rules: marketRules } = args;
    const available =
        parseOptional(screen.balance?.availableBalance, marketRules.scale.quoteDecimals, 'down') ??
        0n;
    const position = screen.position ?? undefined;
    const state = positionState(position, marketRules, args.marketId);
    let marginSettings: PerpsMarginSettings;
    // The leverage of a flat position is not the account's: an order must sign its own leverage change.
    if (state.kind === 'Present' && position?.leverage !== undefined && position.leverage > 0) {
        marginSettings = {
            kind: 'Known',
            mode:
                position.marginMode === 'cross'
                    ? LighterConstants.CrossMargin
                    : LighterConstants.IsolatedMargin,
            initialMarginBps: initialMarginBps(position.leverage)
        };
    } else {
        marginSettings = { kind: 'Unknown' };
    }
    return {
        scope: args.scope,
        marketId: args.marketId,
        freshness: { receivedAtUnixMs: args.receivedAtUnixMs },
        incompleteReason: args.ordersKnown ? undefined : 'open orders are unavailable',
        openEnabled: PerpsBackendMapping.openEnabled(screen.flags),
        availableBalanceQuote: available,
        position: state,
        restingOrders: args.restingOrders,
        marginSettings
    };
};

const isPositionTied = (value: OrderCategory | undefined) =>
    value === 'take_profit' || value === 'stop_loss';

export const restingOrders = (
    orders: readonly Order[] | undefined,
    marketRules: PerpsMarketRules
): PerpsRestingOrder[] =>
    (orders ?? []).flatMap(order => {
        if (order.orderIndex === undefined) return [];
        const { priceDecimals, baseDecimals } = marketRules.scale;
        const trigger = parseOptional(order.triggerPrice, priceDecimals, 'nearest');
        return [
            {
                orderIndex: requirePerpsWireIndex(order.orderIndex, 'order_index'),
                clientOrderIndex:
                    order.clientOrderIndex === undefined
                        ? undefined
                        : requirePerpsWireIndex(order.clientOrderIndex, 'client_order_index'),
                side: side(order.side),
                category: category(order.category),
                orderType: orderType(order.type, order.category),
                status: status(order.status),
                reduceOnly:
                    order.reduceOnly ??
                    (isPositionTied(order.category) || order.category === 'close'),
                positionTied: isPositionTied(order.category),
                remainingBaseAmount: remainingBase(order, baseDecimals),
                limitPrice: parseOptional(order.price, priceDecimals, 'nearest'),
                triggerPrice: trigger !== undefined && trigger > 0n ? trigger : undefined,
                expiryUnixMs: order.expiresAt ? unixMs(order.expiresAt, 'expires_at') : undefined
            }
        ];
    });

/** The auto-close legs a position reports, as the resting orders they are on the venue. */
export const autoCloseRestingOrders = (
    autoClose: PositionAutoClose | null | undefined,
    positionSide: PositionSide | undefined,
    marketRules: PerpsMarketRules
): PerpsRestingOrder[] => {
    const legs: [PositionAutoCloseLeg | null | undefined, OrderCategory][] = [
        [autoClose?.takeProfit, 'take_profit'],
        [autoClose?.stopLoss, 'stop_loss']
    ];
    const { priceDecimals, baseDecimals } = marketRules.scale;
    return legs.flatMap(([leg, legCategory]) => {
        if (!leg || leg.orderIndex === undefined) return [];
        const closingSide: PerpsSide = side(positionSide) === 'Short' ? 'Long' : 'Short';
        return [
            {
                orderIndex: requirePerpsWireIndex(leg.orderIndex, 'order_index'),
                clientOrderIndex:
                    leg.clientOrderIndex === undefined
                        ? undefined
                        : requirePerpsWireIndex(leg.clientOrderIndex, 'client_order_index'),
                side: closingSide,
                category: category(legCategory),
                orderType: orderType(leg.orderType, legCategory),
                status: status(undefined),
                reduceOnly: true,
                positionTied: true,
                remainingBaseAmount: parseOptional(leg.baseSize, baseDecimals, 'down') ?? 0n,
                limitPrice: parseOptional(leg.price, priceDecimals, 'nearest'),
                triggerPrice: parseOptional(leg.triggerPrice, priceDecimals, 'nearest'),
                expiryUnixMs:
                    leg.validTo === undefined || leg.validTo === null
                        ? undefined
                        : toInt64(leg.validTo, 'valid_to') * 1000n
            }
        ];
    });
};

export const positionState = (
    position: Position | undefined,
    marketRules: PerpsMarketRules,
    marketId: bigint
): PerpsPositionState => {
    if (!position) return { kind: 'KnownFlat' };
    const { priceDecimals, baseDecimals, quoteDecimals } = marketRules.scale;
    if (position.size === undefined || position.size === null || position.size === '') {
        throw new PerpsTradingError('validation', 'position has no size');
    }
    if (new BigNumber(position.size).isZero()) return { kind: 'KnownFlat' };
    const base = parseRequired(position.size, baseDecimals, 'size', 'down');
    if (base <= 0n) {
        throw new PerpsTradingError('validation', 'position size rounds to zero');
    }
    return {
        kind: 'Present',
        positionId: positionId(marketId),
        side: side(position.side),
        baseAmount: base,
        entryPrice: parseRequired(
            position.avgEntryPrice,
            priceDecimals,
            'avg_entry_price',
            'nearest'
        ),
        allocatedMarginQuote: parseRequired(
            position.allocatedMargin,
            quoteDecimals,
            'allocated_margin',
            'down'
        ),
        liquidationPrice: parseOptional(position.liquidationPrice, priceDecimals, 'nearest')
    };
};

const remainingBase = (order: Order, decimals: number): bigint => {
    const base = parseOptional(order.baseSize, decimals, 'down') ?? 0n;
    const filled = parseOptional(order.filledBase, decimals, 'up') ?? 0n;
    return base > filled ? base - filled : 0n;
};

export const category = (value: OrderCategory | undefined): PerpsOrderCategory => {
    switch (value) {
        case 'close':
            return 'Close';
        case 'take_profit':
            return 'TakeProfit';
        case 'stop_loss':
            return 'StopLoss';
        case 'liquidation':
            return 'Liquidation';
        default:
            return 'Open';
    }
};

export const orderType = (
    value: OrderType | undefined,
    orderCategory: OrderCategory | undefined
): PerpsRestingOrderType => {
    switch (orderCategory) {
        case 'take_profit':
            return 'TakeProfit';
        case 'stop_loss':
            return 'StopLoss';
        case 'liquidation':
            return 'Liquidation';
        default:
            return value === 'market' ? 'Market' : 'Limit';
    }
};

export const status = (value: OrderStatus | undefined): PerpsRestingOrderStatus => {
    switch (value) {
        case 'new':
            return 'Pending';
        case 'filled':
            return 'Filled';
        case 'canceled':
        case 'rejected':
            return 'Canceled';
        default:
            return 'Open';
    }
};
