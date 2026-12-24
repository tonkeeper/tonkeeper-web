import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { WalletNotificationsWallets } from '@tonkeeper/core/dist/AppSdk';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { useEffect, useMemo } from 'react';

import { useAppSdk } from '../hooks/appSdk';
import { useTranslation } from '../hooks/translation';
import { QueryKey } from '../libs/queryKey';
import { useAccountsStateQuery, useActiveAccountQuery } from './wallet';

const walletIdOf = (account: Parameters<typeof multichainApiWalletCredentials>[0]) =>
    multichainApiWalletCredentials(account)?.walletId;

export const useWalletNotificationsWallets = (): WalletNotificationsWallets => {
    const { data: accounts } = useAccountsStateQuery();
    const { data: activeAccount } = useActiveAccountQuery();
    const { i18n } = useTranslation();

    const walletIds = useMemo(
        () => (accounts ?? []).map(walletIdOf).filter((id): id is string => id !== undefined),
        [accounts]
    );
    const activeWalletId = activeAccount ? walletIdOf(activeAccount) : undefined;
    const locale = i18n.language;

    return useMemo(
        () => ({ walletIds, activeWalletId, locale }),
        [walletIds, activeWalletId, locale]
    );
};

/** Keeps the backend subscription in step with the wallets and the language of the app. */
export const useWalletNotificationsSync = () => {
    const sdk = useAppSdk();
    const wallets = useWalletNotificationsWallets();
    const key = JSON.stringify(wallets);

    useEffect(() => {
        sdk.walletNotifications
            ?.sync(wallets)
            .catch(e => console.warn('wallet notifications sync failed', e));
        // The key holds every field of `wallets`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sdk, key]);
};

export const useWalletNotificationsEnabled = () => {
    const sdk = useAppSdk();
    return useQuery<boolean, Error>(
        [QueryKey.walletNotifications],
        () => sdk.walletNotifications!.isEnabled(),
        { enabled: !!sdk.walletNotifications }
    );
};

export const useSetWalletNotificationsEnabled = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const wallets = useWalletNotificationsWallets();

    return useMutation<void, Error, boolean>(
        async enabled => {
            if (!sdk.walletNotifications) {
                throw new Error('Wallet notifications are not available');
            }
            await sdk.walletNotifications.setEnabled(enabled, wallets);
        },
        { onSettled: () => client.invalidateQueries([QueryKey.walletNotifications]) }
    );
};
