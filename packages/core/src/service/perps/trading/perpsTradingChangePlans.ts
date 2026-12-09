import { v4 as uuidv4 } from 'uuid';

import { chainkit } from '../../../chains/chainkitLoader';
import type { OrderDetail, TradingScreen } from '../../../perpsApiGenerated';
import { toPerpsApiError } from '../perpsApi';
import {
    PerpsAutoCloseChangePlanner,
    autoCloseFromTriggerOrders,
    autoCloseLegsSpec,
    normalizedAutoCloseUpdate,
    perpsAutoCloseUpdate
} from './perpsAutoCloseChange';
import type { PerpsAutoCloseLegs, PerpsPendingAutoCloseChange } from './perpsAutoCloseChange';
import { PerpsBackendMapping, PerpsMarketMath } from './perpsBackendMapping';
import { PerpsLimitOrderChangeSettlement } from './perpsChangeSettlement';
import { PerpsChainIntents } from './perpsChainIntents';
import type {
    PerpsAutoCloseChangeIntent,
    PerpsLimitOrderChangeIntent,
    PerpsMarginChangeIntent,
    PerpsSizeChangeIntent
} from './perpsChainIntents';
import type { PerpsPlannedTrade } from './perpsPlannerHost';
import { PerpsPlannerMapping } from './perpsPlannerMapping';
import type {
    PerpsAutoCloseIntent,
    PerpsMarketContext,
    PerpsOrderCancelIntent,
    PerpsOrderModifyIntent,
    PerpsPositionPresent,
    PerpsSide,
    PerpsTradeIntent
} from './perpsPlannerModels';
import { INT64_MAX, PerpsScaled, toInt64 } from './perpsScaled';
import { PerpsTradingError } from './perpsTradingError';
import type {
    PerpsAutoClose,
    PerpsAutoCloseChangeReview,
    PerpsLimitOrderChangeReview,
    PerpsLimitOrderSummary,
    PerpsMarginChangeReview,
    PerpsSizeChangeReview
} from './perpsTradingModels';
import { resolvedSymbol, signingContext } from './perpsTradingPlans';
import type { PerpsPlanDeps } from './perpsTradingPlans';
import { loadTradingScreen } from './perpsTradingReads';
import type { PerpsTradingReads } from './perpsTradingReads';
import type { PerpsAccountSession } from './perpsTradingSubmit';

export interface PerpsPlannedSizeChange {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsSizeChangeReview;
    readonly side: PerpsSide;
    readonly baseAmount: bigint;
    /** The auto-close target as the planner rounded it; unset when the change leaves the legs alone. */
    readonly normalizedAutoClose?: PerpsAutoClose;
    readonly pendingAutoClose?: PerpsPendingAutoCloseChange;
}

export interface PerpsPlannedMarginChange {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsMarginChangeReview;
    readonly side: PerpsSide;
    readonly allocatedBefore: bigint;
    readonly amountUsd: number;
    readonly isImmediateRisk: boolean;
}

export interface PerpsPlannedAutoCloseChange {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsAutoCloseChangeReview;
    readonly cancelIndexes: readonly bigint[];
}

const positiveAmount = (value: string): number => {
    const amount = PerpsMarketMath.optionalDouble(value);
    if (amount === undefined || !(amount > 0)) {
        throw new PerpsTradingError('validation', 'amount is empty or invalid');
    }
    return amount;
};

/** The base amount that carries `deltaQuote` of the position's margin, down to the base step. */
const partialCloseBase = (
    present: PerpsPositionPresent,
    deltaQuote: bigint,
    baseStep: bigint
): bigint => {
    if (deltaQuote >= present.allocatedMarginQuote) {
        throw new PerpsTradingError('validation', 'amount exceeds position margin');
    }
    const product = present.baseAmount * deltaQuote;
    if (product > INT64_MAX) {
        throw new PerpsTradingError('validation', 'position size is too large');
    }
    const step = baseStep > 1n ? baseStep : 1n;
    const partial = (product / present.allocatedMarginQuote / step) * step;
    if (partial <= 0n) {
        throw new PerpsTradingError('validation', 'amount is too small to reduce the position');
    }
    return partial;
};

const sizeChangeIntent = (args: {
    deps: PerpsPlanDeps;
    intent: PerpsSizeChangeIntent;
    context: PerpsMarketContext;
    present: PerpsPositionPresent;
    operationId: string;
    clientOrderIndex: bigint;
    legs: PerpsAutoCloseLegs;
    closesWholePosition: boolean;
}): PerpsTradeIntent => {
    const { deps, intent, context, present } = args;
    const { quoteDecimals } = context.rules.scale;
    const common = {
        operationId: args.operationId,
        scope: context.scope,
        marketId: toInt64(intent.marketId, 'market_id'),
        positionId: present.positionId,
        side: present.side,
        clientOrderIndex: args.clientOrderIndex,
        autoClose: autoCloseLegsSpec(args.legs)
    };
    if (intent.direction === 'add') {
        const { marginSettings } = context.accountSnapshot;
        return {
            ...common,
            kind: 'Add',
            marginBudgetQuote: PerpsScaled.parse(intent.marginDeltaUsd, quoteDecimals, 'down'),
            initialMarginBps:
                marginSettings.kind === 'Known'
                    ? marginSettings.initialMarginBps
                    : context.rules.minInitialMarginBps,
            order: {
                kind: 'Market',
                maxSlippagePpm: PerpsPlannerMapping.slippagePpm(deps.config.maxSlippage),
                slippageUtilizationPpm: 0n,
                marginSafetyBufferPpm: 0n
            }
        };
    }
    if (present.allocatedMarginQuote <= 0n) {
        throw new PerpsTradingError('validation', 'amount exceeds position margin');
    }
    return {
        ...common,
        kind: 'Close',
        positionBaseAmount: present.baseAmount,
        baseAmount: args.closesWholePosition
            ? undefined
            : partialCloseBase(
                  present,
                  PerpsScaled.parse(intent.marginDeltaUsd, quoteDecimals, 'down'),
                  context.rules.baseStep
              ),
        maxSlippagePpm: PerpsPlannerMapping.slippagePpm(deps.config.closeMaxSlippage)
    };
};

/**
 * An add is a market order that merges into the position; a reduce is a
 * partial close sized by the share of margin it frees, or a whole close when
 * that share is all of it, in which case the auto-close legs go with the
 * position and are not touched.
 */
export const planSizeChange = async (
    deps: PerpsPlanDeps,
    intent: PerpsSizeChangeIntent,
    context: PerpsMarketContext,
    operationId: string = uuidv4(),
    normalizedAutoClose?: PerpsAutoClose
): Promise<PerpsPlannedSizeChange> => {
    const marginDelta = positiveAmount(intent.marginDeltaUsd);
    const present = PerpsChainIntents.requirePosition(context);
    const { scale } = context.rules;
    const closesWholePosition =
        intent.direction === 'reduce' &&
        PerpsChainIntents.closesWholePosition(
            marginDelta,
            PerpsScaled.double(present.allocatedMarginQuote, scale.quoteDecimals)
        );
    const indices = await PerpsChainIntents.clientOrderIndices(context, deps.allocator);
    const legs: PerpsAutoCloseLegs = closesWholePosition
        ? {}
        : PerpsChainIntents.autoCloseLegs({
              update: normalizedAutoCloseUpdate(intent.autoCloseUpdate ?? { kind: 'unchanged' }),
              context,
              now: PerpsPlannerMapping.nowUnixMs(),
              clientOrderIndices: indices
          });
    const planned = await deps.host.plan(
        sizeChangeIntent({
            deps,
            intent,
            context,
            present,
            operationId,
            clientOrderIndex: indices.order,
            legs,
            closesWholePosition
        }),
        context
    );
    const symbol = await resolvedSymbol(deps, context, intent.marketId);
    const oldNotionalUsd =
        PerpsScaled.double(present.baseAmount, scale.baseDecimals) *
        PerpsScaled.double(present.entryPrice, scale.priceDecimals);
    const sdk = chainkit();
    const { review } = planned.plan;
    let mapped: PerpsSizeChangeReview;
    if (review instanceof sdk.PerpsAddReview) {
        mapped = PerpsPlannerMapping.addReview({
            review,
            symbol,
            feePpm: PerpsPlannerMapping.displayedTakerFeePpm('open', context),
            direction: 'add',
            allocatedMarginBefore: present.allocatedMarginQuote,
            oldBase: present.baseAmount,
            oldEntry: present.entryPrice,
            oldNotionalUsd,
            liquidationBefore: present.liquidationPrice
        });
    } else if (review instanceof sdk.PerpsCloseReview) {
        mapped = PerpsPlannerMapping.closeSizeReview({
            review,
            symbol,
            feePpm: PerpsPlannerMapping.displayedTakerFeePpm('close', context),
            direction: 'reduce',
            marginDeltaUsd: marginDelta,
            leverage: context.leverage,
            oldBase: present.baseAmount,
            oldEntry: present.entryPrice,
            oldNotionalUsd,
            liquidationBefore: present.liquidationPrice
        });
    } else {
        throw new PerpsTradingError('protocolFailure', 'unexpected size-change review');
    }
    return {
        operationId,
        planned,
        review: { ...mapped, cancelled: legs.cancelled },
        side: present.side,
        baseAmount: present.baseAmount,
        normalizedAutoClose: normalizedAutoClose ?? legs.target,
        pendingAutoClose: legs.pending
    };
};

export const planMarginChange = async (
    deps: PerpsPlanDeps,
    intent: PerpsMarginChangeIntent,
    context: PerpsMarketContext,
    operationId: string = uuidv4()
): Promise<PerpsPlannedMarginChange> => {
    const amountUsd = positiveAmount(intent.amountUsd);
    const present = PerpsChainIntents.requirePosition(context);
    const planned = await deps.host.plan(
        PerpsChainIntents.margin(intent, context, present, operationId),
        context
    );
    const { review } = planned.plan;
    if (!(review instanceof chainkit().PerpsMarginReview)) {
        throw new PerpsTradingError('protocolFailure', 'unexpected margin review');
    }
    const mapped = PerpsPlannerMapping.marginReview({
        review,
        symbol: await resolvedSymbol(deps, context, intent.marketId),
        direction: intent.direction,
        side: PerpsPlannerMapping.tradeSide(present.side),
        leverage: context.leverage,
        allocatedBefore: present.allocatedMarginQuote,
        liquidationBefore: present.liquidationPrice
    });
    return {
        operationId,
        planned,
        review: mapped,
        side: present.side,
        allocatedBefore: present.allocatedMarginQuote,
        amountUsd,
        isImmediateRisk: mapped.isImmediateRisk
    };
};

/**
 * Plans against the legs the signing read holds, not the ones the sheet was
 * drawn from. A target the venue already holds is `nothingToChange`, unless
 * the read could not see the orders, which says nothing about the legs.
 */
export const planAutoCloseChange = async (
    deps: PerpsPlanDeps,
    intent: PerpsAutoCloseChangeIntent,
    context: PerpsMarketContext,
    operationId: string = uuidv4()
): Promise<PerpsPlannedAutoCloseChange> => {
    const present = PerpsChainIntents.requirePosition(context);
    const legs = intent.leftovers
        ? PerpsAutoCloseChangePlanner.leftovers(
              intent.leftovers,
              PerpsChainIntents.restingTriggerOrders(context)
          )
        : PerpsChainIntents.autoCloseLegs({
              update: intent.renewsExpiry
                  ? { kind: 'replace', autoClose: intent.target }
                  : perpsAutoCloseUpdate(
                        intent.target,
                        autoCloseFromTriggerOrders(PerpsChainIntents.restingTriggerOrders(context))
                    ),
              context,
              now: PerpsPlannerMapping.nowUnixMs(),
              clientOrderIndices: await PerpsChainIntents.clientOrderIndices(
                  context,
                  deps.allocator
              ),
              renewsExpiry: intent.renewsExpiry,
              firstOfKind: intent.renewsExpiry === true
          });
    if (!legs.pending) {
        throw new PerpsTradingError(
            context.accountSnapshot.incompleteReason !== undefined
                ? 'tradingUnavailable'
                : 'nothingToChange'
        );
    }
    const chainIntent: PerpsAutoCloseIntent = {
        kind: 'AutoClose',
        operationId,
        scope: context.scope,
        marketId: toInt64(intent.marketId, 'market_id'),
        positionId: present.positionId,
        side: present.side,
        autoClose: autoCloseLegsSpec(legs)
    };
    const planned = await deps.host.plan(chainIntent, context);
    const { review } = planned.plan;
    if (!(review instanceof chainkit().PerpsAutoCloseReview)) {
        throw new PerpsTradingError('protocolFailure', 'unexpected auto-close review');
    }
    return {
        operationId,
        planned,
        review: {
            ...PerpsPlannerMapping.autoCloseReview(review, context.rules.scale),
            cancelled: legs.cancelled
        },
        cancelIndexes: legs.pending.restingOrderIndexes
    };
};

export interface PerpsPlannedLimitOrderChange {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsLimitOrderChangeReview;
}

const readOrderDetail = async (
    deps: PerpsTradingReads,
    id: string
): Promise<OrderDetail | undefined> => {
    try {
        return await deps.api.orders.getOrder({ id });
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (error.isNotFound) return undefined;
        throw error;
    }
};

/**
 * Plans a cancel or a modify of the order at `intent.orderIndex` on the
 * market, read fresh from the venue. An order that left the book is read
 * back by its id: a cancel of one already gone has nothing to do, and one
 * that filled is too late. A modify refuses any size but the one the user
 * saw, so a smaller remainder goes back to the review.
 */
export const planLimitOrderChange = async (
    deps: PerpsPlanDeps & PerpsTradingReads,
    intent: PerpsLimitOrderChangeIntent,
    session: PerpsAccountSession,
    operationId: string = uuidv4()
): Promise<PerpsPlannedLimitOrderChange> => {
    const screen = await loadTradingScreen(deps, intent.marketId);
    const ordersReadable = PerpsBackendMapping.ordersReadable(screen);
    const restingOrder = (): PerpsLimitOrderSummary | undefined => {
        if (intent.kind === 'cancel' && intent.legOf !== undefined) {
            return PerpsBackendMapping.autoCloseLeg(
                screen.openOrders,
                intent.orderIndex,
                intent.legOf
            );
        }
        return (
            PerpsBackendMapping.limitOrders(screen.openOrders).find(
                order => order.orderIndex === intent.orderIndex
            ) ??
            (intent.kind === 'cancel'
                ? PerpsBackendMapping.autoCloseLeg(screen.openOrders, intent.orderIndex)
                : undefined)
        );
    };
    const resting = ordersReadable ? restingOrder() : undefined;
    let order: PerpsLimitOrderSummary;
    let confirmedScreen: TradingScreen | undefined;
    if (resting) {
        order = resting;
    } else if (!ordersReadable) {
        throw new PerpsTradingError('tradingUnavailable');
    } else if (intent.kind === 'cancel' && !intent.orderId) {
        throw new PerpsTradingError('nothingToChange');
    } else {
        const detail = intent.orderId ? await readOrderDetail(deps, intent.orderId) : undefined;
        // An order picked on another market's page must not be changed against this one.
        const detailMarket = detail?.order?.marketIndex;
        if (detailMarket !== undefined && detailMarket !== intent.marketId) {
            throw new PerpsTradingError('stalePreparedTransaction');
        }
        order = PerpsBackendMapping.changeTarget(detail, intent.kind);
        confirmedScreen = {
            ...screen,
            openOrders: [...(screen.openOrders ?? []), ...(detail?.order ? [detail.order] : [])]
        };
    }
    const context = await signingContext(
        deps,
        session,
        intent.marketId,
        undefined,
        confirmedScreen && Promise.resolve(confirmedScreen)
    );
    const marketId = toInt64(intent.marketId, 'market_id');
    if (intent.kind === 'cancel') {
        const cancel: PerpsOrderCancelIntent = {
            kind: 'OrderCancel',
            operationId,
            scope: context.scope,
            marketId,
            orderIndex: intent.orderIndex
        };
        return {
            operationId,
            planned: await deps.host.plan(cancel, context),
            review: { order, kind: 'cancel', baseAmount: order.remainingBaseAmount }
        };
    }

    const { scale } = context.rules;
    const signedOrder = context.accountSnapshot.restingOrders.find(
        candidate => candidate.orderIndex === intent.orderIndex
    );
    if (!signedOrder) throw new PerpsTradingError('orderNotFound');
    const remaining = signedOrder.remainingBaseAmount;
    if (remaining !== PerpsScaled.scale(intent.baseAmount, scale.baseDecimals, 'nearest')) {
        throw new PerpsTradingError('stalePreparedTransaction');
    }
    const modify: PerpsOrderModifyIntent = {
        kind: 'OrderModify',
        operationId,
        scope: context.scope,
        marketId,
        orderIndex: intent.orderIndex,
        baseAmount: remaining,
        price: PerpsScaled.scale(intent.limitPrice, scale.priceDecimals, 'nearest')
    };
    const planned = await deps.host.plan(modify, context);
    const { review } = planned.plan;
    if (!(review instanceof chainkit().PerpsOrderModifyReview)) {
        throw new PerpsTradingError('protocolFailure', 'unexpected modify review');
    }
    const limitPrice = PerpsScaled.double(review.price, scale.priceDecimals);
    if (PerpsLimitOrderChangeSettlement.pricesMatch(limitPrice, order.limitPrice)) {
        throw new PerpsTradingError('nothingToChange');
    }
    return {
        operationId,
        planned,
        review: {
            order,
            kind: 'modify',
            limitPrice,
            baseAmount: PerpsScaled.double(remaining, scale.baseDecimals)
        }
    };
};
