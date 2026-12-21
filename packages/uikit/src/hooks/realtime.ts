import { useActiveAccountQuery, useActiveApi, useActiveTonNetwork } from '../state/wallet';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { anyOfKeysParts, QueryKey } from '../libs/queryKey';
import { useAppContext } from './appContext';
import { createCappedDebounce } from '@tonkeeper/core/dist/utils/debounce-with-cap';
import { Network } from '@tonkeeper/core/dist/entries/network';

const SSE_DEBOUNCE_MS = 1000;
const SSE_MAX_WAIT_MS = 5000;

// These poll on their own. The security guard is not listed: it re-reads the wallet's extensions
// on a message to catch a plugin added from another app.
const TWO_FA_KEYS: unknown[] = [QueryKey.twoFAWalletConfig, QueryKey.twoFASecurityState];

const isTwoFAQuery = (queryKey: readonly unknown[]) => TWO_FA_KEYS.includes(queryKey[0]);

export const useRealtimeUpdatesInvalidation = () => {
    const { data: activeAccount } = useActiveAccountQuery();
    const activeTonWallet = activeAccount?.activeTonWallet;
    const activeTonWalletAddress = activeTonWallet?.rawAddress;

    const client = useQueryClient();
    const api = useActiveApi();
    const { mainnetConfig, testnetConfig } = useAppContext();
    const network = useActiveTonNetwork();

    const apiKey = useMemo(() => {
        return network === Network.TESTNET ? testnetConfig.tonApiV2Key : mainnetConfig.tonApiV2Key;
    }, [network, mainnetConfig.tonApiV2Key, testnetConfig.tonApiV2Key]);

    const apiPath = `${api.tonApiV2.basePath}/v2/sse/accounts/transactions`;

    useEffect(() => {
        if (!apiKey || !activeTonWalletAddress) {
            return;
        }
        // Skip the TON-side SSE stream for multichain accounts. The
        // multichain home reads through `useMultichainWalletAssets`,
        // not the TON-only `QueryKey.wallet`/`QueryKey.account` caches
        // this invalidator targets, so the connection is wasted work.
        if (activeAccount?.type === 'multichain') {
            return;
        }

        const url = new URL(apiPath);
        url.searchParams.append('accounts', activeTonWalletAddress);
        url.searchParams.append('token', apiKey);

        const sse = new EventSource(url.toString());

        // The gap lets tonapi refresh the balances; messages inside it share one refetch.
        // The cap keeps a steady stream from postponing the refetch forever.
        const debounced = createCappedDebounce(
            () => {
                client.invalidateQueries({
                    predicate: query =>
                        !isTwoFAQuery(query.queryKey) &&
                        anyOfKeysParts(QueryKey.wallet, QueryKey.account, activeTonWalletAddress)
                            .predicate!(query)
                });
            },
            SSE_DEBOUNCE_MS,
            SSE_MAX_WAIT_MS
        );
        const invalidator = debounced.schedule;

        sse.onopen = () => {
            invalidator();
        };
        sse.onmessage = event => {
            const data = JSON.parse(event.data);
            if (data.account_id) {
                invalidator();
            }
        };

        return () => {
            debounced.cancel();
            sse.close();
        };
    }, [activeAccount?.type, activeTonWalletAddress, apiPath, apiKey, client]);
};
