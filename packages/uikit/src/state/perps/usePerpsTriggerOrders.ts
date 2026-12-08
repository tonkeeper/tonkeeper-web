import { useQuery } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    PerpsPositionSummary,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';
import { usePerpsTrading } from './usePerpsTrading';

const VISIBLE_POLL_MS = 10_000;

/**
 * The take profit and stop loss orders the venue holds for a position. Keyed
 * under the positions, so a trade that refreshes the positions refreshes them
 * too; also re-read every ten seconds while the page is on screen, as they can
 * fire or change elsewhere. Empty while unknown.
 */
export const usePerpsTriggerOrders = (
    position: Pick<PerpsPositionSummary, 'marketId' | 'side'> | undefined
): readonly PerpsTriggerOrderSummary[] => {
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const { service } = usePerpsTrading();
    const marketId = position?.marketId;
    const side = position?.side;

    const { data } = useQuery(
        [QueryKey.perpsPositions, walletId, 'triggers', marketId, side],
        async () => (await service!.restingTriggerOrders(marketId!, side!)) ?? [],
        {
            enabled: service !== undefined && marketId !== undefined && side !== undefined,
            refetchInterval: () =>
                document.visibilityState === 'visible' ? VISIBLE_POLL_MS : false,
            refetchOnWindowFocus: false,
            retry: false
        }
    );

    return data ?? EMPTY;
};

const EMPTY: readonly PerpsTriggerOrderSummary[] = [];
