import BigNumber from 'bignumber.js';

import type {
    Market,
    OpenPosition,
    Order,
    OrderAutoCloseLeg,
    OrderDetail,
    OrderSide,
    PortfolioOrder,
    PositionAutoClose,
    PositionAutoCloseLeg,
    PositionSide,
    PositionStateOrder,
    TradingFlags,
    TradingScreen
} from '../../../perpsApiGenerated';
import { PerpsWireIndex, perpsWireIndex } from '../perpsWireIndex';
import { tkPositionId } from './perpsPlannerRules';
import { PerpsTradingError } from './perpsTradingError';
import type {
    PerpsAccountSnapshot,
    PerpsLimitOrderChangeKind,
    PerpsLimitOrderSummary,
    PerpsPortfolioOrder,
    PerpsPositionSummary,
    PerpsTradeSide,
    PerpsTradingFlags,
    PerpsTriggerOrderKind,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';

/** A tk-perps decimal string in screen units; a missing or malformed one reads as nothing. */
const optionalDouble = (value: string | null | undefined): number | undefined => {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;
    const parsed = new BigNumber(trimmed);
    return parsed.isFinite() ? parsed.toNumber() : undefined;
};

const double = (value: string | null | undefined): number => optionalDouble(value) ?? 0;

export const PerpsMarketMath = { double, optionalDouble } as const;

const exactDecimal = (value: string | null | undefined): BigNumber => {
    const parsed = new BigNumber(value ?? '');
    return parsed.isFinite() ? parsed : new BigNumber(0);
};

const bigintOrZero = (value: PerpsWireIndex | null | undefined): bigint =>
    perpsWireIndex(value) ?? 0n;

const expirySeconds = (date: Date | null | undefined): number =>
    date ? Math.trunc(date.getTime() / 1000) || 0 : 0;

const tradeSide = (value: PositionSide | OrderSide | undefined): PerpsTradeSide =>
    value === 'short' ? 'short' : 'long';

const leverage = (value: number | undefined): number | undefined =>
    value !== undefined && value > 0 ? value : undefined;

const position = (open: OpenPosition): PerpsPositionSummary | undefined => {
    if (open.marketIndex === undefined) return undefined;
    const baseSize = Math.abs(double(open.size));
    if (!(baseSize > 0)) return undefined;
    const margin = double(open.margin);
    return {
        positionId: open.id ?? tkPositionId(open.marketIndex),
        marketId: open.marketIndex,
        symbol: open.symbol ?? '',
        side: tradeSide(open.side),
        baseSize,
        notionalUsd: Math.abs(double(open.positionValue)),
        marginUsd: margin,
        equityUsd: optionalDouble(open.equity) ?? margin + double(open.unrealizedPnl),
        leverage: leverage(open.leverage),
        roiPercent: optionalDouble(open.roiPct),
        entryPrice: double(open.avgEntryPrice),
        liquidationPrice: double(open.liquidationPrice),
        unrealizedPnlUsd: double(open.unrealizedPnl),
        realizedPnlUsd: double(open.realizedPnl),
        fundingPaidUsd: optionalDouble(open.fundingPaid),
        liquidationDistancePercent: optionalDouble(open.liquidationDistancePct),
        markPrice: optionalDouble(open.markPrice)
    };
};

const snapshot = (args: {
    availableBalance: string;
    collateral?: string;
    equity?: string;
    transferableBalance?: string;
    positions?: readonly OpenPosition[];
    openOrders?: readonly PortfolioOrder[];
}): PerpsAccountSnapshot => ({
    availableBalance: args.availableBalance,
    collateral: args.collateral ?? args.availableBalance,
    equity: args.equity ?? args.availableBalance,
    transferableBalance: args.transferableBalance,
    positions: (args.positions ?? []).flatMap(open => position(open) ?? []),
    openOrders: portfolioOrders(args.openOrders)
});

/**
 * Whether the order list the screen returned can be trusted. The venue answers with the
 * list itself: without a usable read-only token it is absent, and an account that simply
 * holds nothing on this market answers with an empty one. `cancel_enabled` is not that
 * answer — it is derived from the orders and says only whether there is one to cancel.
 */
const ordersReadable = (screen: TradingScreen): boolean => screen.openOrders !== undefined;

/**
 * A flag the venue did not send is not a refusal. Deciding otherwise has the client
 * answer for the venue, and that answer reaches the user as a statement about where
 * they live; the venue refuses on its own when it means to. The screen still gates the
 * button, where a person can see what is greyed out and why.
 */
const openEnabled = (flags: TradingFlags | undefined): boolean => flags?.openEnabled ?? true;

const tradingFlags = (flags: TradingFlags | undefined): PerpsTradingFlags | undefined =>
    flags && {
        openEnabled: flags.openEnabled,
        closeEnabled: flags.closeEnabled,
        cancelEnabled: flags.cancelEnabled,
        addMarginEnabled: flags.addMarginEnabled,
        removeMarginEnabled: flags.removeMarginEnabled,
        autoCloseEnabled: flags.autoCloseEnabled
    };

const isBelowMinimum = (order: Order, market: Market | undefined): boolean => {
    if (!market) return false;
    const remaining = exactDecimal(order.baseSize).minus(exactDecimal(order.filledBase));
    return (
        remaining.lt(exactDecimal(market.minSizeBase)) ||
        remaining.times(exactDecimal(order.price)).lt(exactDecimal(market.minSizeQuote))
    );
};

const orderLegTriggerOrder = (
    leg: OrderAutoCloseLeg | null | undefined,
    kind: PerpsTriggerOrderKind,
    side: PerpsTradeSide
): PerpsTriggerOrderSummary | undefined => {
    const triggerPrice = double(leg?.triggerPrice);
    if (!leg || !(triggerPrice > 0)) return undefined;
    return {
        orderIndex: bigintOrZero(leg.orderIndex),
        clientOrderIndex: bigintOrZero(leg.clientOrderIndex),
        kind,
        side,
        triggerPrice,
        baseAmount: 0,
        expiresAtSeconds: leg.validTo ?? 0
    };
};

/** The TP/SL placed with a limit order, on the side that closes the position it opens. */
const autoCloseLegsOf = (order: Order): PerpsTriggerOrderSummary[] => {
    const closingSide: PerpsTradeSide =
        tradeSide(order.side ?? 'long') === 'long' ? 'short' : 'long';
    return [
        orderLegTriggerOrder(order.autoClose?.takeProfit, 'takeProfit', closingSide),
        orderLegTriggerOrder(order.autoClose?.stopLoss, 'stopLoss', closingSide)
    ].flatMap(leg => leg ?? []);
};

/**
 * A TP/SL leg of a resting limit order, by either of its indices, shaped as
 * an order so that a cancel can address it. With `parentOrderIndex` only the
 * legs of that limit order are searched.
 */
const autoCloseLeg = (
    orders: readonly Order[] | undefined,
    key: bigint,
    parentOrderIndex?: bigint
): PerpsLimitOrderSummary | undefined => {
    const leg = (orders ?? [])
        .filter(
            order =>
                parentOrderIndex === undefined ||
                bigintOrZero(order.orderIndex) === parentOrderIndex
        )
        .flatMap(autoCloseLegsOf)
        .find(
            candidate =>
                candidate.orderIndex === key ||
                (candidate.clientOrderIndex !== 0n && candidate.clientOrderIndex === key)
        );
    return (
        leg && {
            id: '',
            orderIndex: leg.orderIndex,
            clientOrderIndex: leg.clientOrderIndex,
            side: leg.side,
            limitPrice: leg.triggerPrice,
            remainingBaseAmount: leg.baseAmount,
            filledBaseAmount: 0,
            expiresAtSeconds: leg.expiresAtSeconds,
            isBelowMarketMinimum: false
        }
    );
};

const restingOrder = (order: Order): PerpsLimitOrderSummary | undefined => {
    if (order.orderIndex === undefined) return undefined;
    const price = double(order.price);
    const remaining = Math.max(0, double(order.baseSize) - double(order.filledBase));
    if (!(price > 0) || !(remaining > 0)) return undefined;
    return {
        id: order.id ?? '',
        orderIndex: bigintOrZero(order.orderIndex),
        clientOrderIndex: bigintOrZero(order.clientOrderIndex),
        side: tradeSide(order.side ?? 'long'),
        limitPrice: price,
        remainingBaseAmount: remaining,
        filledBaseAmount: double(order.filledBase),
        expiresAtSeconds: expirySeconds(order.expiresAt),
        isBelowMarketMinimum: false,
        autoCloseLegs: autoCloseLegsOf(order)
    };
};

const limitOrder = (order: Order): PerpsLimitOrderSummary | undefined => {
    if (order.type !== 'limit') return undefined;
    if (order.category !== undefined && order.category !== 'open') return undefined;
    if (order.reduceOnly === true) return undefined;
    return restingOrder(order);
};

const limitOrders = (
    orders: readonly Order[] | undefined,
    market?: Market
): PerpsLimitOrderSummary[] =>
    (orders ?? []).flatMap(order => {
        const summary = limitOrder(order);
        return summary ? [{ ...summary, isBelowMarketMinimum: isBelowMinimum(order, market) }] : [];
    });

/**
 * The account's resting orders on every market. What part of an order has
 * filled is in the position; only what still rests is the order.
 */
const portfolioOrders = (orders: readonly PortfolioOrder[] | undefined): PerpsPortfolioOrder[] =>
    (orders ?? []).flatMap(order => {
        const summary = restingOrder(order);
        if (order.marketIndex === undefined || !order.symbol || !summary) return [];
        return [
            {
                marketId: order.marketIndex,
                symbol: order.symbol,
                order: summary,
                marginUsd: optionalDouble(order.margin),
                leverage: leverage(order.leverage)
            }
        ];
    });

const triggerOrder = (order: Order): PerpsTriggerOrderSummary | undefined => {
    let kind: PerpsTriggerOrderKind;
    if (order.category === 'take_profit') kind = 'takeProfit';
    else if (order.category === 'stop_loss') kind = 'stopLoss';
    else return undefined;
    const triggerPrice = double(order.triggerPrice);
    if (!(triggerPrice > 0) || order.orderIndex === undefined) return undefined;
    return {
        orderIndex: bigintOrZero(order.orderIndex),
        clientOrderIndex: bigintOrZero(order.clientOrderIndex),
        kind,
        side: tradeSide(order.side ?? 'long'),
        triggerPrice,
        baseAmount: Math.abs(double(order.baseSize) - double(order.filledBase)),
        expiresAtSeconds: expirySeconds(order.expiresAt)
    };
};

const triggerOrders = (orders: readonly Order[] | undefined): PerpsTriggerOrderSummary[] =>
    (orders ?? []).flatMap(order => triggerOrder(order) ?? []);

const legTriggerOrder = (
    leg: PositionAutoCloseLeg,
    kind: PerpsTriggerOrderKind,
    side: PerpsTradeSide
): PerpsTriggerOrderSummary | undefined => {
    const triggerPrice = double(leg.triggerPrice);
    if (!(triggerPrice > 0)) return undefined;
    return {
        orderIndex: bigintOrZero(leg.orderIndex),
        clientOrderIndex: bigintOrZero(leg.clientOrderIndex),
        kind,
        side,
        triggerPrice,
        baseAmount: Math.abs(double(leg.baseSize)),
        expiresAtSeconds: leg.validTo ?? 0,
        projectedROIPercent: optionalDouble(leg.projectedRoiPct)
    };
};

const triggerOrdersFromAutoClose = (
    autoClose: PositionAutoClose | null | undefined,
    side: PerpsTradeSide
): PerpsTriggerOrderSummary[] => {
    const orders: PerpsTriggerOrderSummary[] = [];
    const takeProfit =
        autoClose?.takeProfit && legTriggerOrder(autoClose.takeProfit, 'takeProfit', side);
    if (takeProfit) orders.push(takeProfit);
    const stopLoss = autoClose?.stopLoss && legTriggerOrder(autoClose.stopLoss, 'stopLoss', side);
    if (stopLoss) orders.push(stopLoss);
    return orders;
};

const matchingOrder = (orders: readonly Order[], orderIndex: bigint): Order | undefined =>
    orders.find(order => perpsWireIndex(order.orderIndex) === orderIndex);

const isRejected = (order: Order): boolean => order.status === 'rejected';
const isFilled = (order: Order): boolean => order.status === 'filled';
const isCanceled = (order: Order): boolean => order.status === 'canceled';

const isStateOrderFilled = (order: PositionStateOrder): boolean =>
    order.status.toLowerCase() === 'filled' || double(order.filledBase) > 0;

const isStateOrderCanceled = (order: PositionStateOrder): boolean => {
    const status = order.status.toLowerCase();
    return status.startsWith('canceled') || status === 'cancelled' || status === 'rejected';
};

const isStateOrderWorking = (order: PositionStateOrder): boolean =>
    !isStateOrderFilled(order) && !isStateOrderCanceled(order);

const isSlippageCancel = (status: string): boolean =>
    status.toLowerCase().startsWith('canceled-too-much-slippage');

/**
 * A failed reconcile status as the error the user sees. The literals are
 * `PerpsTkReconcile`'s statuses; importing them would close an import cycle,
 * as that module reads this one at load.
 */
const rejectionError = (status: string): PerpsTradingError => {
    switch (status) {
        case 'order_filled':
            return new PerpsTradingError('orderFilledBeforeCancel');
        case 'order_gone':
            return new PerpsTradingError('orderNotFound');
        case 'position_gone':
            return new PerpsTradingError('positionNotFound');
        default:
            return isSlippageCancel(status)
                ? new PerpsTradingError('slippageExceeded', status)
                : new PerpsTradingError('serverRejected', status);
    }
};

/**
 * The resting limit order a cancel or modify acts on. An order that no longer
 * rests leaves a cancel nothing to do when it was already canceled or
 * refused, and too late when it filled.
 */
const changeTarget = (
    detail: OrderDetail | undefined,
    kind: PerpsLimitOrderChangeKind
): PerpsLimitOrderSummary => {
    const order = detail?.order;
    if (!order) throw new PerpsTradingError('orderNotFound');
    if (detail?.resting === true) {
        const resting = limitOrder(order);
        if (resting) return resting;
    }
    if (kind !== 'cancel') throw new PerpsTradingError('orderNotFound');
    if (isFilled(order)) throw new PerpsTradingError('orderFilledBeforeCancel');
    throw new PerpsTradingError(
        isCanceled(order) || isRejected(order) ? 'nothingToChange' : 'orderNotFound'
    );
};

export const PerpsBackendMapping = {
    snapshot,
    position,
    ordersReadable,
    openEnabled,
    tradingFlags,
    limitOrders,
    portfolioOrders,
    autoCloseLegsOf,
    autoCloseLeg,
    triggerOrders,
    triggerOrdersFromAutoClose,
    matchingOrder,
    isRejected,
    isFilled,
    isCanceled,
    isStateOrderFilled,
    isStateOrderCanceled,
    isStateOrderWorking,
    isSlippageCancel,
    rejectionError,
    changeTarget,
    tradeSide
} as const;
