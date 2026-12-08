import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { perpsOpenLeverageEntry } from '@tonkeeper/core/dist/service/perps/perpsWalletData';

import { useAppSdk } from '../../hooks/appSdk';
import { QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';

type OpenLeverages = Record<string, number>;

/**
 * The leverage last sent in an open order on this market from the active
 * wallet, shared by long and short and kept across launches. Unset before
 * the first order.
 */
export const usePerpsOpenLeverage = (marketId: number) => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;

    const remembered = useQuery(
        [QueryKey.perpsOpenLeverage, walletId, marketId],
        async () => {
            const all = await sdk.storage.get<OpenLeverages>(AppKey.PERPS_OPEN_LEVERAGE);
            return all?.[perpsOpenLeverageEntry(walletId!, marketId)] ?? null;
        },
        { enabled: walletId !== undefined, staleTime: Infinity }
    );

    const remember = useMutation(async (leverage: number) => {
        if (walletId === undefined) return;
        const all = (await sdk.storage.get<OpenLeverages>(AppKey.PERPS_OPEN_LEVERAGE)) ?? {};
        await sdk.storage.set(AppKey.PERPS_OPEN_LEVERAGE, {
            ...all,
            [perpsOpenLeverageEntry(walletId, marketId)]: leverage
        });
        client.setQueryData([QueryKey.perpsOpenLeverage, walletId, marketId], leverage);
    });

    return {
        leverage: remembered.data ?? undefined,
        isLoading: remembered.isLoading && remembered.fetchStatus !== 'idle',
        remember: remember.mutate
    };
};
