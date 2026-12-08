import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { PERPS_TRADING_CONFIG } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingPlans';

import { QueryKey } from '../../../../../libs/queryKey';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';

/** The floor the apps keep under the venue's own minimum. */
const MINIMUM_MARGIN_USD = 1;

/**
 * The least margin an open takes at this leverage: the venue's minimum from
 * the planner, never under $1. Until the planner has read the market it is
 * $1, as on iOS, so the form does not flash a minimum it has not checked.
 */
export const usePerpsOpenMinimumMargin = (args: {
    marketId: number;
    side: 'long' | 'short';
    leverage: number;
    limitPrice?: BigNumber;
}): BigNumber => {
    const { service, walletId } = usePerpsTrading();
    const { data } = useQuery(
        [
            QueryKey.perpsOpenPreview,
            'minimum',
            walletId,
            args.marketId,
            args.side,
            args.leverage,
            args.limitPrice?.toFixed()
        ],
        () =>
            service!.minimumOpenMarginUsd({
                marketId: args.marketId,
                side: args.side,
                marginUsd: '1',
                leverage: args.leverage,
                maxSlippage: PERPS_TRADING_CONFIG.maxSlippage,
                limitPrice: args.limitPrice?.toNumber()
            }),
        {
            enabled: service !== undefined,
            retry: false,
            staleTime: 30_000,
            refetchOnWindowFocus: false
        }
    );
    // Rounded up to the cent, so a margin typed at the shown minimum clears it.
    const venue = new BigNumber(data ?? 0).decimalPlaces(2, BigNumber.ROUND_UP);
    return BigNumber.max(MINIMUM_MARGIN_USD, venue);
};
