import { v4 as uuidv4 } from 'uuid';

import type { TruncatedOrderBook } from '../../../perpsApiGenerated';
import type {
    PerpetualMarketSnapshot,
    PerpsMarketContext,
    PerpsMarketRules,
    PerpsMarkPrice,
    PerpsSide,
    PerpsTradeIntent
} from './perpsPlannerModels';
import { INT64_MAX, PerpsScaled, parseRequired, pow10 } from './perpsScaled';

/** Which book side a plan reads, how deep, and whether it needs the mark. */
export interface PerpsSnapshotNeed {
    readonly side?: PerpsSide;
    readonly coverageQuote: bigint;
    readonly includeMark: boolean;
}

const clampInt64 = (value: bigint) => (value > INT64_MAX ? INT64_MAX : value);

const maxBigint = (a: bigint, b: bigint) => (a > b ? a : b);

export const snapshotNeed = (
    intent: PerpsTradeIntent,
    marketContext: Pick<PerpsMarketContext, 'mark' | 'rules'>
): PerpsSnapshotNeed => {
    const mark = marketContext.mark?.price ?? 0n;
    const quoteScale = pow10(marketContext.rules.scale.quoteDecimals);
    const notional = (base: bigint) =>
        base > 0n && mark > 0n ? maxBigint(quoteScale, clampInt64(base * mark * 2n)) : quoteScale;
    switch (intent.kind) {
        case 'Open':
        case 'Add': {
            const budget =
                (intent.marginBudgetQuote * 20000n) / BigInt(Math.max(intent.initialMarginBps, 1));
            return {
                side: intent.order.kind === 'Market' ? intent.side : undefined,
                coverageQuote: maxBigint(quoteScale, clampInt64(budget)),
                includeMark: true
            };
        }
        case 'Close':
            return {
                side: intent.side === 'Long' ? 'Short' : 'Long',
                coverageQuote: notional(intent.baseAmount ?? intent.positionBaseAmount),
                includeMark: true
            };
        case 'OrderCancel':
            return { coverageQuote: 0n, includeMark: false };
        case 'AutoClose':
        case 'Margin':
        case 'OrderModify':
            return { coverageQuote: quoteScale, includeMark: true };
    }
};

export const effectiveTakerFeePpm = (
    intent: PerpsTradeIntent,
    marketRules: PerpsMarketRules
): bigint => {
    switch (intent.kind) {
        case 'Open':
        case 'Add':
            return marketRules.takerFeePpm + marketRules.integrator.open.takerFeePpm;
        case 'Close':
            return marketRules.takerFeePpm + marketRules.integrator.close.takerFeePpm;
        default:
            return marketRules.takerFeePpm;
    }
};

/** The taker rate a review shows: the venue's rate for this account's tier, plus the integrator's. */
export const displayedTakerFeePpm = (kind: 'open' | 'close', context: PerpsMarketContext): bigint =>
    (context.venueTakerFeePpm ?? context.rules.takerFeePpm) +
    context.rules.integrator[kind].takerFeePpm;

export const marketSnapshot = (args: {
    side: PerpsSide;
    coverageQuote: bigint;
    book: TruncatedOrderBook;
    mark?: PerpsMarkPrice;
    marketId: bigint;
    rules: PerpsMarketRules;
    environment: string;
    receivedAtUnixMs: bigint;
}): PerpetualMarketSnapshot => {
    const { priceDecimals, baseDecimals } = args.rules.scale;
    const source = args.side === 'Short' ? args.book.bids : args.book.asks;
    const levels = (source ?? []).map(level => ({
        price: parseRequired(level.price, priceDecimals, 'book.price', 'nearest'),
        baseAmount: parseRequired(level.size, baseDecimals, 'book.size', 'down')
    }));
    return {
        snapshotId: uuidv4(),
        marketId: args.marketId,
        environment: args.environment,
        receivedAtUnixMs: args.receivedAtUnixMs,
        book: {
            side: args.side,
            levels,
            truncatedAtCoverage: args.book.truncated,
            requestedCoverageQuote: args.coverageQuote
        },
        mark: args.mark
    };
};

export const markSnapshot = (args: {
    marketId: bigint;
    environment: string;
    mark?: PerpsMarkPrice;
    receivedAtUnixMs: bigint;
}): PerpetualMarketSnapshot => ({
    snapshotId: uuidv4(),
    marketId: args.marketId,
    environment: args.environment,
    receivedAtUnixMs: args.receivedAtUnixMs,
    sourceUpdatedAtUnixMs: args.mark?.observedAtUnixMs,
    mark: args.mark
});

/** A live price wins over the screen's decimal when it scales to a usable value. */
export const markPrice = (args: {
    decimal?: string | null;
    live?: number;
    decimals: number;
    nowUnixMs: bigint;
}): PerpsMarkPrice | undefined => {
    if (args.live !== undefined && args.live > 0) {
        try {
            const scaled = PerpsScaled.scale(args.live, args.decimals, 'nearest');
            if (scaled > 0n) return { price: scaled, observedAtUnixMs: args.nowUnixMs };
        } catch {
            // An unscalable live price falls back to the screen's decimal.
        }
    }
    if (args.decimal === undefined || args.decimal === null) return undefined;
    return {
        price: PerpsScaled.parse(args.decimal, args.decimals, 'nearest'),
        observedAtUnixMs: args.nowUnixMs
    };
};
