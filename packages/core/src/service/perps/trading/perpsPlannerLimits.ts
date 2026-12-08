import type { PerpsTradeBounds } from '@tonkeeper/chainkit';

import type {
    PerpetualMarketSnapshot,
    PerpsMarketContext,
    PerpsMarketRules,
    PerpsOpenIntent,
    PerpsPositionPresent
} from './perpsPlannerModels';
import {
    perpsValue,
    toSdkAccountSnapshot,
    toSdkMarketSnapshot,
    toSdkPositionState,
    toSdkRules
} from './perpsPlannerSdk';
import { toSdkTradeIntent } from './perpsPlannerSdkIntent';
import { PerpsScaled, divideRounding, pow10 } from './perpsScaled';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsMarginChangeLimits, PerpsSizeChangeLimits } from './perpsTradingModels';

/*
 * What a screen may offer before anything is prepared. `bounds` is the SDK's
 * `Perpetual#bounds`, which the JS build hands out only from a `Perpetual`.
 */

type LimitsContext = Pick<PerpsMarketContext, 'mark' | 'rules' | 'accountSnapshot'>;

/** USD cents, rounded toward +∞ (`up`) or −∞ (`down`). */
const usdCents = (numerator: bigint, denominator: bigint, rounding: 'up' | 'down'): number =>
    Number(divideRounding(numerator * 100n, denominator, rounding)) / 100;

const usd = (quote: bigint, decimals: number, rounding: 'up' | 'down'): number =>
    usdCents(quote, pow10(decimals), rounding);

/** The share of the position's margin that `baseAmount` of it carries. */
const reduceMarginUsd = (
    baseAmount: bigint,
    present: PerpsPositionPresent,
    decimals: number,
    rounding: 'up' | 'down'
): number =>
    usdCents(
        baseAmount * present.allocatedMarginQuote,
        present.baseAmount * pow10(decimals),
        rounding
    );

export const requirePosition = (
    marketContext: Pick<PerpsMarketContext, 'accountSnapshot'>
): PerpsPositionPresent => {
    const { position } = marketContext.accountSnapshot;
    if (position.kind !== 'Present') throw new PerpsTradingError('positionNotFound');
    return position;
};

const requireMark = (marketContext: Pick<PerpsMarketContext, 'mark'>): bigint => {
    const mark = marketContext.mark?.price;
    if (mark === undefined) throw new PerpsTradingError('validation', 'mark price is missing');
    return mark;
};

export const minimumOpenMarginUsd = (args: {
    open: PerpsOpenIntent;
    rules: PerpsMarketRules;
    marketSnapshot?: PerpetualMarketSnapshot;
    nowUnixMs: bigint;
    bounds: PerpsTradeBounds;
}): number => {
    const openBounds = perpsValue(
        args.bounds.openBounds(
            toSdkTradeIntent(args.open),
            toSdkRules(args.rules),
            args.marketSnapshot ? toSdkMarketSnapshot(args.marketSnapshot) : null,
            args.nowUnixMs
        )
    );
    return PerpsScaled.double(openBounds.minMarginBudgetQuote, args.rules.scale.quoteDecimals);
};

export const marginChangeLimits = (
    marketContext: LimitsContext,
    bounds: PerpsTradeBounds
): PerpsMarginChangeLimits => {
    const mark = requireMark(marketContext);
    const { rules } = marketContext;
    const marginBounds = perpsValue(
        bounds.marginBounds(
            toSdkAccountSnapshot(marketContext.accountSnapshot),
            toSdkRules(rules),
            mark
        )
    );
    if (marginBounds.unavailable) {
        throw new PerpsTradingError(
            'validation',
            `margin bounds are unavailable: ${marginBounds.unavailable}`
        );
    }
    const decimals = rules.scale.quoteDecimals;
    return {
        minUsd: usd(rules.minAdjustMarginQuote, decimals, 'up'),
        maxAddUsd: usd(marginBounds.maxAddQuote, decimals, 'down'),
        maxReduceUsd: usd(marginBounds.maxRemoveQuote, decimals, 'down')
    };
};

export const sizeChangeLimits = (
    marketContext: LimitsContext,
    bounds: PerpsTradeBounds
): PerpsSizeChangeLimits => {
    const mark = requireMark(marketContext);
    const present = requirePosition(marketContext);
    const sdkRules = toSdkRules(marketContext.rules);
    const close = perpsValue(bounds.closeBounds(toSdkPositionState(present), sdkRules, mark));
    const add = perpsValue(
        bounds.addBounds(toSdkAccountSnapshot(marketContext.accountSnapshot), sdkRules, mark, null)
    );
    const unavailable = close.unavailable ?? add.unavailable;
    if (unavailable) {
        throw new PerpsTradingError(
            'validation',
            `size change bounds are unavailable: ${unavailable}`
        );
    }
    const decimals = marketContext.rules.scale.quoteDecimals;
    const minPartial = close.minPartialBaseAmount;
    const maxPartial = close.maxPartialBaseAmount;
    return {
        maxAddUsd: usd(add.maxMarginBudgetQuote, decimals, 'down'),
        minReduceUsd:
            minPartial === null || minPartial === undefined
                ? undefined
                : reduceMarginUsd(minPartial, present, decimals, 'up'),
        maxReduceUsd:
            maxPartial === null || maxPartial === undefined
                ? undefined
                : reduceMarginUsd(maxPartial, present, decimals, 'down'),
        allocatedMarginUsd: usd(present.allocatedMarginQuote, decimals, 'down')
    };
};
