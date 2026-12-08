import { useQuery } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    getPerpsPortfolio,
    PerpsPortfolio
} from '@tonkeeper/core/dist/service/perps/perpsPositions';
import {
    PerpsPortfolioOrder,
    PerpsPositionSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';
import { usePerpsAccount } from './usePerpsAccount';

const VISIBLE_POLL_MS = 2_000;
const HIDDEN_POLL_MS = 10_000;

/**
 * The active wallet's Lighter portfolio, re-read every two seconds while the
 * page is on screen and every ten while it is not. An account that is not
 * active yet holds nothing and is not asked. Positions and orders share one
 * read, so the filled part of an order and what still rests of it agree.
 */
const usePerpsPortfolio = <T>(select: (portfolio: PerpsPortfolio) => T) => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const { data: account } = usePerpsAccount();

    return useQuery<PerpsPortfolio, Error, T>(
        [QueryKey.perpsPositions, credentials?.walletId],
        () => getPerpsPortfolio(credentials!),
        {
            enabled: credentials !== undefined && account?.kind === 'active',
            refetchInterval: () =>
                document.visibilityState === 'visible' ? VISIBLE_POLL_MS : HIDDEN_POLL_MS,
            refetchIntervalInBackground: true,
            refetchOnWindowFocus: false,
            select
        }
    );
};

const positionsOf = (portfolio: PerpsPortfolio) => portfolio.positions;

const openOrdersOf = (portfolio: PerpsPortfolio) =>
    [...portfolio.openOrders].sort((a, b) =>
        a.marketId !== b.marketId
            ? a.marketId - b.marketId
            : a.order.orderIndex < b.order.orderIndex
            ? -1
            : a.order.orderIndex > b.order.orderIndex
            ? 1
            : 0
    );

/** The open positions of the active wallet's Lighter account. */
export const usePerpsPositions = () =>
    usePerpsPortfolio<readonly PerpsPositionSummary[]>(positionsOf);

/** The resting limit orders, by market and then by the order they were placed in. */
export const usePerpsOpenOrders = () =>
    usePerpsPortfolio<readonly PerpsPortfolioOrder[]>(openOrdersOf);
