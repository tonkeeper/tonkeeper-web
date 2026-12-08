import type {
    PerpsAddReview,
    PerpsAutoCloseReview,
    PerpsCloseReview as SdkPerpsCloseReview,
    PerpsMarginReview,
    PerpsOpenReview
} from '@tonkeeper/chainkit';

import type { PerpsScale } from './perpsPlannerModels';
import { tradeSide } from './perpsPlannerRules';
import { PerpsScaled } from './perpsScaled';
import type {
    PerpsAutoClose,
    PerpsAutoCloseChangeReview,
    PerpsAutoCloseTrigger,
    PerpsCloseReview,
    PerpsLiquidationUnavailableReason,
    PerpsMarginChangeDirection,
    PerpsMarginChangeReview,
    PerpsOpenOrderReview,
    PerpsSizeChangeDirection,
    PerpsSizeChangeReview,
    PerpsTradeSide,
    PerpsValueChange
} from './perpsTradingModels';

const { double, optionalDouble } = PerpsScaled;

/** Takes a `PerpsLiquidationUnavailable` entry name as the reviews report it. */
export const PerpsLiquidationReasonMapper = {
    map: (reason: string | null | undefined): PerpsLiquidationUnavailableReason => {
        switch (reason) {
            case 'FlatPosition':
                return 'flatPosition';
            case 'MissingMark':
                return 'missingMark';
            case 'MissingCollateral':
                return 'missingCollateral';
            case 'MissingMaintenanceFraction':
                return 'missingMaintenanceFraction';
            case 'ZeroDenominator':
                return 'zeroDenominator';
            case 'NegativePrice':
                return 'negativePrice';
            default:
                return 'unknown';
        }
    }
} as const;

const unavailableReason = (review: {
    readonly liquidationPrice: bigint | null | undefined;
    readonly liquidationUnavailableReason: string | null | undefined;
}): PerpsLiquidationUnavailableReason | undefined =>
    review.liquidationPrice === null || review.liquidationPrice === undefined
        ? PerpsLiquidationReasonMapper.map(review.liquidationUnavailableReason)
        : undefined;

/** A fee in ppm, as a percent. */
const feeRatePercent = (feePpm: bigint): number => double(feePpm, 4);

export const openReview = (args: {
    review: PerpsOpenReview;
    symbol: string;
    feePpm: bigint;
    setsIsolatedMargin: boolean;
}): PerpsOpenOrderReview => {
    const { review, symbol } = args;
    const { scale } = review;
    const notionalUsd = double(review.notionalQuote, scale.quoteDecimals);
    return {
        symbol,
        marginUsd:
            review.orderKind === 'Limit'
                ? (notionalUsd * review.initialMarginBps) / 10000
                : double(review.estimatedCollateralQuote, scale.quoteDecimals),
        entryPrice: double(review.estimatedEntryPrice, scale.priceDecimals),
        liquidationPrice: optionalDouble(review.liquidationPrice, scale.priceDecimals),
        notionalUsd,
        baseSize: double(review.baseAmount, scale.baseDecimals),
        estimatedFeeUsd: double(review.estimatedFeeQuote, scale.quoteDecimals),
        feeRatePercent: feeRatePercent(args.feePpm),
        liquidationUnavailableReason: unavailableReason(review),
        setsIsolatedMargin: args.setsIsolatedMargin,
        worstPrice: double(review.priceBoundOrLimit, scale.priceDecimals)
    };
};

export const closeReview = (args: {
    review: SdkPerpsCloseReview;
    symbol: string;
    feePpm: bigint;
    leverage: number | undefined;
}): PerpsCloseReview => {
    const { review, symbol, leverage } = args;
    const { scale } = review;
    return {
        symbol,
        side: tradeSide(review.side),
        leverage,
        marginUsd: double(review.estimatedReturnedMarginQuote, scale.quoteDecimals),
        notionalUsd: double(review.notionalQuote, scale.quoteDecimals),
        baseSize: double(review.estimatedFillBaseAmount, scale.baseDecimals),
        estimatedFeeUsd: double(review.estimatedFeeQuote, scale.quoteDecimals),
        feeRatePercent: feeRatePercent(args.feePpm),
        estimatedPnlUsd: double(review.estimatedRealizedPnlQuote, scale.quoteDecimals),
        estimatedReceiveUsd: double(review.estimatedReceiveQuote, scale.quoteDecimals),
        worstPrice: double(review.priceBound, scale.priceDecimals)
    };
};

export const liquidationChange = (
    after: bigint | null | undefined,
    before: bigint | undefined,
    decimals: number
): PerpsValueChange | undefined => {
    const next = optionalDouble(after, decimals);
    if (next === undefined) return undefined;
    return { old: before === undefined ? next : double(before, decimals), new: next };
};

export const addReview = (args: {
    review: PerpsAddReview;
    symbol: string;
    feePpm: bigint;
    direction: PerpsSizeChangeDirection;
    allocatedMarginBefore: bigint;
    oldBase: bigint;
    oldEntry: bigint;
    oldNotionalUsd: number;
    liquidationBefore?: bigint;
}): PerpsSizeChangeReview => {
    const { review } = args;
    const { scale } = review;
    const mergedBase = double(review.mergedBaseAmount, scale.baseDecimals);
    const mergedEntry = double(review.mergedEntryPrice, scale.priceDecimals);
    return {
        symbol: args.symbol,
        direction: args.direction,
        side: tradeSide(review.side),
        leverage:
            review.initialMarginBps > 0 ? Math.round(10000 / review.initialMarginBps) : undefined,
        marginDeltaUsd: double(
            review.estimatedCollateralQuote - args.allocatedMarginBefore,
            scale.quoteDecimals
        ),
        entryPrice: { old: double(args.oldEntry, scale.priceDecimals), new: mergedEntry },
        notionalUsd: { old: args.oldNotionalUsd, new: mergedBase * mergedEntry },
        baseSize: { old: double(args.oldBase, scale.baseDecimals), new: mergedBase },
        liquidationPrice: liquidationChange(
            review.liquidationPrice,
            args.liquidationBefore,
            scale.priceDecimals
        ),
        liquidationUnavailableReason: unavailableReason(review),
        estimatedFeeUsd: double(review.estimatedFeeQuote, scale.quoteDecimals),
        feeRatePercent: feeRatePercent(args.feePpm),
        closesWholePosition: false,
        worstPrice: double(review.priceBoundOrLimit, scale.priceDecimals)
    };
};

export const closeSizeReview = (args: {
    review: SdkPerpsCloseReview;
    symbol: string;
    feePpm: bigint;
    direction: PerpsSizeChangeDirection;
    marginDeltaUsd: number;
    leverage?: number;
    oldBase: bigint;
    oldEntry: bigint;
    oldNotionalUsd: number;
    liquidationBefore?: bigint;
}): PerpsSizeChangeReview => {
    const { review } = args;
    const { scale } = review;
    const entry = double(args.oldEntry, scale.priceDecimals);
    const remainingBase = double(review.remainingBaseAmount, scale.baseDecimals);
    return {
        symbol: args.symbol,
        direction: args.direction,
        side: tradeSide(review.side),
        leverage: args.leverage,
        marginDeltaUsd: args.marginDeltaUsd,
        entryPrice: { old: entry, new: entry },
        notionalUsd: { old: args.oldNotionalUsd, new: remainingBase * entry },
        baseSize: { old: double(args.oldBase, scale.baseDecimals), new: remainingBase },
        liquidationPrice: liquidationChange(
            review.liquidationPrice,
            args.liquidationBefore,
            scale.priceDecimals
        ),
        liquidationUnavailableReason: unavailableReason(review),
        estimatedFeeUsd: double(review.estimatedFeeQuote, scale.quoteDecimals),
        feeRatePercent: feeRatePercent(args.feePpm),
        closesWholePosition: review.fullExit,
        worstPrice: double(review.priceBound, scale.priceDecimals)
    };
};

export const marginReview = (args: {
    review: PerpsMarginReview;
    symbol: string;
    direction: PerpsMarginChangeDirection;
    side: PerpsTradeSide;
    leverage?: number;
    allocatedBefore: bigint;
    liquidationBefore?: bigint;
}): PerpsMarginChangeReview => {
    const { review } = args;
    const { scale } = review;
    return {
        symbol: args.symbol,
        direction: args.direction,
        side: args.side,
        leverage: args.leverage,
        amountUsd: double(review.amountQuote, scale.quoteDecimals),
        allocatedMargin: {
            old: double(args.allocatedBefore, scale.quoteDecimals),
            new: double(review.allocatedMarginAfterQuote, scale.quoteDecimals)
        },
        liquidationPrice: liquidationChange(
            review.liquidationPrice,
            args.liquidationBefore,
            scale.priceDecimals
        ),
        liquidationUnavailableReason: unavailableReason(review),
        isImmediateRisk: review.isImmediateRisk
    };
};

/** Unset when neither leg has a trigger. */
export const autoClose = (
    takeProfitTrigger: bigint | null | undefined,
    stopLossTrigger: bigint | null | undefined,
    priceDecimals: number
): PerpsAutoClose | undefined => {
    const trigger = (price: bigint | null | undefined): PerpsAutoCloseTrigger | undefined => {
        const triggerPrice = optionalDouble(price, priceDecimals);
        return triggerPrice === undefined ? undefined : { triggerPrice };
    };
    const takeProfit = trigger(takeProfitTrigger);
    const stopLoss = trigger(stopLossTrigger);
    return takeProfit || stopLoss ? { takeProfit, stopLoss } : undefined;
};

export const autoCloseReview = (
    review: PerpsAutoCloseReview,
    scale: PerpsScale
): PerpsAutoCloseChangeReview => ({
    side: tradeSide(review.side),
    new: autoClose(review.takeProfitTrigger, review.stopLossTrigger, scale.priceDecimals)
});
