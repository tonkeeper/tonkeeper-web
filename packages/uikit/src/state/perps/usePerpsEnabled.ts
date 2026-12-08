import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { PerpsAccess, perpsAccessOf } from '@tonkeeper/core/dist/service/perps/perpsAccess';
import { useAppContext } from '../../hooks/appContext';
import { QueryKey, TonkeeperApiKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';

/** Perps access from the mainnet boot config, since Lighter runs on mainnet only. */
export const usePerpsAccess = (): PerpsAccess => {
    const { mainnetConfig } = useAppContext();
    return perpsAccessOf(mainnetConfig);
};

/**
 * The boot config's Perps access alone, without the account check: what
 * hides the `perps` promo banner and story.
 */
export const usePerpsFlag = (): boolean => usePerpsAccess() !== 'hidden';

/** Deposits and trading are off for the user's region; the markets stay open to look at. */
export const usePerpsRegionRestricted = (): boolean => usePerpsAccess() === 'restricted';

/**
 * Whether the active account gets Perps. tk-perps resolves the Lighter
 * account from `X-Wallet-ID`, so only a multichain account holding a
 * backend wallet id can trade.
 */
export const useIsPerpsEnabled = (): boolean => {
    const flag = usePerpsFlag();
    const account = useActiveAccount();
    return flag && multichainApiWalletCredentials(account) !== undefined;
};

/**
 * Reads the boot config again when Perps opens and when the app comes back to
 * the front, so the region check follows a change of network or location
 * without a restart. A failed read keeps the config the app has.
 */
export const usePerpsAccessRefresh = () => {
    const client = useQueryClient();
    useEffect(() => {
        const refresh = () =>
            void client.invalidateQueries([QueryKey.tonkeeperApi, TonkeeperApiKey.config]);
        const onVisible = () => {
            if (document.visibilityState === 'visible') refresh();
        };
        refresh();
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
    }, [client]);
};
