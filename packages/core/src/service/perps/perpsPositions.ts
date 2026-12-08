import BigNumber from 'bignumber.js';

import { MultichainWalletAuthHeadersSource } from '../chainkit/multichainApiAuth';
import { createPerpsApi, toPerpsApiError } from './perpsApi';
import { PerpsBackendMapping } from './trading/perpsBackendMapping';
import type {
    PerpsLimitOrderSummary,
    PerpsPortfolioOrder,
    PerpsPositionSummary
} from './trading/perpsTradingModels';

export interface PerpsPortfolio {
    /** One per market at most. */
    readonly positions: readonly PerpsPositionSummary[];
    /** The resting limit orders; the part of one that filled is in `positions`. */
    readonly openOrders: readonly PerpsPortfolioOrder[];
}

/** What the wallet's Lighter account holds now: its positions and its resting limit orders. */
export const getPerpsPortfolio = async (
    wallet: MultichainWalletAuthHeadersSource,
    fetchImpl?: typeof fetch
): Promise<PerpsPortfolio> => {
    const portfolio = await createPerpsApi(wallet, fetchImpl)
        .portfolio.getPortfolio()
        .catch(async e => {
            throw await toPerpsApiError(e);
        });
    const { positions, openOrders } = PerpsBackendMapping.snapshot({
        availableBalance: portfolio.balance?.availableBalance ?? '0',
        positions: portfolio.positions,
        openOrders: portfolio.openOrders
    });
    return { positions, openOrders };
};

/** Under the market's smallest order, a modify is refused; the order can only be cancelled. */
export const isPerpsOrderBelowMarketMinimum = (
    order: PerpsLimitOrderSummary,
    market: { minSizeBase: string; minSizeQuote: string }
): boolean => {
    const remaining = new BigNumber(order.remainingBaseAmount);
    const minBase = new BigNumber(market.minSizeBase);
    const minQuote = new BigNumber(market.minSizeQuote);
    return (
        (minBase.isFinite() && remaining.lt(minBase)) ||
        (minQuote.isFinite() && remaining.times(order.limitPrice).lt(minQuote))
    );
};

export interface PerpsPositionsTotal {
    /** What the positions are worth together: their margins with the profit or loss. */
    equityUsd: number;
    pnlUsd: number;
    /** The profit or loss over the margin put in, not an average of the positions' own percents. */
    roiPercent: number;
}

export const perpsPositionsTotal = (
    positions: readonly PerpsPositionSummary[]
): PerpsPositionsTotal => {
    const sum = (value: (position: PerpsPositionSummary) => number) =>
        positions.reduce((total, position) => total + value(position), 0);
    const marginUsd = sum(position => position.marginUsd);
    const pnlUsd = sum(position => position.unrealizedPnlUsd);
    return {
        equityUsd: sum(position => position.equityUsd),
        pnlUsd,
        roiPercent: marginUsd > 0 ? (pnlUsd / marginUsd) * 100 : 0
    };
};
