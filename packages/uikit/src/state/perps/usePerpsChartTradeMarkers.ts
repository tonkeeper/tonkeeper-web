import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppKey } from '@tonkeeper/core/dist/Keys';

import { useAppSdk } from '../../hooks/appSdk';
import { QueryKey } from '../../libs/queryKey';

/** Whether the perps chart marks the account's trades; on until turned off, for the whole device. */
export const usePerpsChartTradeMarkers = () => {
    const sdk = useAppSdk();
    return useQuery(
        [QueryKey.perpsChartTradeMarkers],
        async () => (await sdk.storage.get<boolean>(AppKey.PERPS_CHART_TRADE_MARKERS)) !== false
    );
};

export const useSetPerpsChartTradeMarkers = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    return useMutation(
        async (shown: boolean) => {
            await sdk.storage.set(AppKey.PERPS_CHART_TRADE_MARKERS, shown);
            return shown;
        },
        {
            onMutate: shown => client.setQueryData([QueryKey.perpsChartTradeMarkers], shown),
            onSuccess: shown => client.setQueryData([QueryKey.perpsChartTradeMarkers], shown)
        }
    );
};
