import {
    PerpsAutoCloseChangePlanner,
    isAutoCloseEmpty,
    staleLegIndexes
} from './perpsAutoCloseChange';
import type {
    PerpsAutoCloseLeftovers,
    PerpsAutoCloseLegs,
    PerpsAutoCloseUpdate
} from './perpsAutoCloseChange';
import { reserveClientOrderIndices, reviewClientOrderIndices } from './perpsClientOrderIndices';
import type {
    PerpsClientOrderIndexAllocator,
    PerpsClientOrderIndices
} from './perpsClientOrderIndices';
import type {
    PerpsAutoCloseLeg,
    PerpsAutoCloseSpec,
    PerpsMarginIntent,
    PerpsMarketContext,
    PerpsOpenIntent,
    PerpsOrderSpec,
    PerpsPositionPresent
} from './perpsPlannerModels';
import {
    LighterConstants,
    initialMarginBps,
    nowUnixMs,
    side,
    slippagePpm,
    tradeSide
} from './perpsPlannerRules';
import { PerpsScaled, toInt64 } from './perpsScaled';
import { PerpsTradingError } from './perpsTradingError';
import type {
    PerpsAutoClose,
    PerpsAutoCloseTrigger,
    PerpsMarginChangeDirection,
    PerpsSizeChangeDirection,
    PerpsTradeSide,
    PerpsTriggerOrderKind,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';

/** An open as the screen asks for it; a positive `limitPrice` makes it a resting limit. */
export interface PerpsOpenMarketIntent {
    readonly marketId: number;
    readonly side: PerpsTradeSide;
    readonly marginUsd: string;
    readonly leverage: number;
    readonly maxSlippage: number;
    readonly autoClose?: PerpsAutoClose;
    readonly limitPrice?: number;
    /**
     * The ROI a leg was set as, when the user picked a percent. The leg is
     * moved after the fill so that it keeps this ROI on the actual entry.
     */
    readonly takeProfitROIPercent?: number;
    readonly stopLossROIPercent?: number;
}

/**
 * Adds to or reduces an open position by `marginDeltaUsd` of its margin. The
 * auto-close update is what the user changed against the legs the venue held
 * when the screen read them; it rides along with the resizing order.
 */
export interface PerpsSizeChangeIntent {
    readonly marketId: number;
    readonly direction: PerpsSizeChangeDirection;
    readonly marginDeltaUsd: string;
    readonly autoCloseUpdate?: PerpsAutoCloseUpdate;
    /** As on an open: an add moves a leg set as an ROI once it fills. */
    readonly takeProfitROIPercent?: number;
    readonly stopLossROIPercent?: number;
}

/** A reduce within a cent of the whole margin closes the position, so no partial dust is left. */
const closesWholePosition = (marginDeltaUsd: number, positionMarginUsd: number): boolean =>
    marginDeltaUsd > 0 && Math.abs(marginDeltaUsd - positionMarginUsd) < 0.01;

/** The full TP/SL state wanted on the position; an empty target clears the resting legs. */
export interface PerpsAutoCloseChangeIntent {
    readonly marketId: number;
    readonly target: PerpsAutoClose;
    /** Places a target the venue already holds again, to push its expiry out. */
    readonly renewsExpiry?: boolean;
    /**
     * A correction the wallet signs on its own, the user did not ask for it: ROI
     * legs moved to the actual entry of a filled order, or the old legs a
     * cut-short replace left.
     */
    readonly correctsEntry?: boolean;
    /** Cancels only the old legs a cut-short replace left; `target` is not read. */
    readonly leftovers?: PerpsAutoCloseLeftovers;
}

export interface PerpsMarginChangeIntent {
    readonly marketId: number;
    readonly direction: PerpsMarginChangeDirection;
    readonly amountUsd: string;
}

/**
 * A change to one resting limit order, addressed by its venue index on the
 * market. `orderId` reads the order back once it left the book; a TP/SL leg
 * of a limit order is cancelled with an empty one.
 */
export type PerpsLimitOrderChangeIntent =
    | {
          readonly kind: 'modify';
          readonly marketId: number;
          readonly orderIndex: bigint;
          readonly limitPrice: number;
          /**
           * The remaining size the user saw: the modify replaces the whole
           * order, so a larger size read at signing is refused, not signed.
           */
          readonly baseAmount: number;
          readonly orderId: string;
      }
    | {
          readonly kind: 'cancel';
          readonly marketId: number;
          readonly orderIndex: bigint;
          readonly orderId: string;
          /** Makes `orderIndex` a TP/SL leg key, looked up among the legs of this limit order only. */
          readonly legOf?: bigint;
      };

const ORDER_LIFETIME_MS = 28n * 24n * 60n * 60n * 1000n;

const orderExpiryUnixMs = (now: bigint): bigint => {
    const expiry = now + ORDER_LIFETIME_MS;
    return expiry < LighterConstants.MaxTimestamp ? expiry : LighterConstants.MaxTimestamp;
};

const autoCloseLeg = (
    trigger: PerpsAutoCloseTrigger | undefined,
    now: bigint,
    clientOrderIndex: bigint,
    priceDecimals: number
): PerpsAutoCloseLeg | undefined =>
    trigger && {
        triggerPrice: PerpsScaled.scale(trigger.triggerPrice, priceDecimals, 'nearest'),
        expiryUnixMs: orderExpiryUnixMs(now),
        clientOrderIndex
    };

const autoCloseSpec = (
    autoClose: PerpsAutoClose | undefined,
    now: bigint,
    priceDecimals: number,
    indices: PerpsClientOrderIndices
): PerpsAutoCloseSpec | undefined => {
    if (!autoClose || isAutoCloseEmpty(autoClose)) return undefined;
    return {
        takeProfit: autoCloseLeg(autoClose.takeProfit, now, indices.takeProfit, priceDecimals),
        stopLoss: autoCloseLeg(autoClose.stopLoss, now, indices.stopLoss, priceDecimals)
    };
};

/*
 * A user intent plus one market read, as the intent the SDK planner takes.
 * Review and submission share it, so the figure shown to the user and the
 * trade actually signed are built by the same code.
 */

const open = (
    intent: PerpsOpenMarketIntent,
    context: PerpsMarketContext,
    operationId: string,
    clientOrderIndices: PerpsClientOrderIndices
): PerpsOpenIntent => {
    const now = nowUnixMs();
    const { priceDecimals, quoteDecimals } = context.rules.scale;
    const order: PerpsOrderSpec =
        intent.limitPrice !== undefined && intent.limitPrice > 0
            ? {
                  kind: 'Limit',
                  limitPrice: PerpsScaled.scale(intent.limitPrice, priceDecimals, 'nearest'),
                  postOnly: false,
                  orderExpiryUnixMs: orderExpiryUnixMs(now)
              }
            : {
                  kind: 'Market',
                  maxSlippagePpm: slippagePpm(intent.maxSlippage),
                  slippageUtilizationPpm: 0n,
                  marginSafetyBufferPpm: 0n
              };
    return {
        kind: 'Open',
        operationId,
        scope: context.scope,
        marketId: toInt64(intent.marketId, 'market_id'),
        side: side(intent.side),
        marginBudgetQuote: PerpsScaled.parse(intent.marginUsd, quoteDecimals, 'down'),
        initialMarginBps: initialMarginBps(intent.leverage),
        clientOrderIndex: clientOrderIndices.order,
        order,
        autoClose: autoCloseSpec(intent.autoClose, now, priceDecimals, clientOrderIndices)
    };
};

const margin = (
    intent: PerpsMarginChangeIntent,
    context: PerpsMarketContext,
    present: PerpsPositionPresent,
    operationId: string
): PerpsMarginIntent => {
    const amountQuote = PerpsScaled.parse(
        intent.amountUsd,
        context.rules.scale.quoteDecimals,
        'down'
    );
    if (intent.direction === 'reduce' && amountQuote >= present.allocatedMarginQuote) {
        throw new PerpsTradingError('validation', 'amount exceeds position margin');
    }
    return {
        kind: 'Margin',
        operationId,
        scope: context.scope,
        marketId: toInt64(intent.marketId, 'market_id'),
        positionId: present.positionId,
        amountQuote,
        addToPosition: intent.direction === 'add'
    };
};

const restingTriggerOrders = (context: PerpsMarketContext): PerpsTriggerOrderSummary[] => {
    const { priceDecimals, baseDecimals } = context.rules.scale;
    return context.accountSnapshot.restingOrders.flatMap(order => {
        let kind: PerpsTriggerOrderKind;
        if (order.category === 'TakeProfit') kind = 'takeProfit';
        else if (order.category === 'StopLoss') kind = 'stopLoss';
        else return [];
        if (order.triggerPrice === undefined) return [];
        return [
            {
                orderIndex: order.orderIndex,
                clientOrderIndex: order.clientOrderIndex ?? 0n,
                kind,
                side: tradeSide(order.side),
                triggerPrice: PerpsScaled.double(order.triggerPrice, priceDecimals),
                baseAmount: PerpsScaled.double(order.remainingBaseAmount, baseDecimals),
                expiresAtSeconds: Number((order.expiryUnixMs ?? 0n) / 1000n)
            }
        ];
    });
};

/**
 * The one translation of an auto-close change, whether it is the whole
 * operation or rides along with a size change; what to do with a change that
 * asks for nothing is left to the caller.
 */
const autoCloseLegs = (args: {
    update: PerpsAutoCloseUpdate;
    context: PerpsMarketContext;
    now: bigint;
    clientOrderIndices: PerpsClientOrderIndices;
    renewsExpiry?: boolean;
    /** An unattended change that takes the first order of a kind rather than refuse two. */
    firstOfKind?: boolean;
}): PerpsAutoCloseLegs => {
    const { update, context, now, clientOrderIndices } = args;
    if (update.kind === 'unchanged') return {};
    const target: PerpsAutoClose = update.kind === 'clear' ? {} : update.autoClose;
    const { priceDecimals } = context.rules.scale;
    const txPlan = PerpsAutoCloseChangePlanner.plan(
        target,
        restingTriggerOrders(context),
        args.renewsExpiry,
        args.firstOfKind
    );
    switch (txPlan.kind) {
        case 'noChange':
            return { target: isAutoCloseEmpty(target) ? undefined : target };
        case 'replace':
            return {
                takeProfit: autoCloseLeg(
                    txPlan.target.takeProfit,
                    now,
                    clientOrderIndices.takeProfit,
                    priceDecimals
                ),
                stopLoss: autoCloseLeg(
                    txPlan.target.stopLoss,
                    now,
                    clientOrderIndices.stopLoss,
                    priceDecimals
                ),
                replacedTakeProfit: txPlan.stale.takeProfit,
                replacedStopLoss: txPlan.stale.stopLoss,
                cancelled: txPlan.cancelled,
                target: txPlan.target,
                pending: {
                    target: txPlan.target,
                    restingOrderIndexes: staleLegIndexes(txPlan.stale)
                }
            };
        case 'clear':
            return {
                replacedTakeProfit: txPlan.stale.takeProfit,
                replacedStopLoss: txPlan.stale.stopLoss,
                cancelled: txPlan.cancelled,
                pending: { restingOrderIndexes: staleLegIndexes(txPlan.stale) }
            };
    }
};

/** Review-only scopes never sign, so their indices stay out of storage. */
const clientOrderIndices = (
    context: PerpsMarketContext,
    allocator: PerpsClientOrderIndexAllocator
): Promise<PerpsClientOrderIndices> =>
    context.scope.isReviewOnly
        ? Promise.resolve(reviewClientOrderIndices())
        : reserveClientOrderIndices(allocator);

const requirePosition = (context: PerpsMarketContext): PerpsPositionPresent => {
    const { position } = context.accountSnapshot;
    if (position.kind !== 'Present') throw new PerpsTradingError('positionNotFound');
    return position;
};

export const PerpsChainIntents = {
    open,
    margin,
    autoCloseLegs,
    restingTriggerOrders,
    clientOrderIndices,
    orderExpiryUnixMs,
    requirePosition,
    closesWholePosition
} as const;
