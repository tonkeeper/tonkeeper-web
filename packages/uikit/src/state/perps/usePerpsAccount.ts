import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    getPerpsAccountState,
    PerpsAccountState
} from '@tonkeeper/core/dist/service/perps/perpsAccount';
import {
    perpsAccountNeedsActivation,
    settlePerpsStoredAccountIndex
} from '@tonkeeper/core/dist/service/perps/perpsAccountReadiness';
import { cachedPerpsTradingKey } from '@tonkeeper/core/dist/service/perps/perpsTradingKey';
import { readPerpsStoredAccountIndex } from '@tonkeeper/core/dist/service/perps/perpsWalletData';

import { useAppSdk } from '../../hooks/appSdk';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';

const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

/**
 * The active wallet's Lighter account. Keeps retrying on the native
 * schedule, so the screens stay in their resolving look until it answers
 * rather than offering a deposit to an account that may already be funded.
 */
export const usePerpsAccount = () => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());

    return useQuery<PerpsAccountState, Error>(
        [QueryKey.perpsAccount, credentials?.walletId],
        () => getPerpsAccountState(credentials!),
        {
            enabled: credentials !== undefined,
            retry: true,
            retryDelay: attempt => RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)],
            refetchOnWindowFocus: false
        }
    );
};

/**
 * Whether the active account needs activation before it trades on this
 * device: Lighter holds no trading key, or this session holds none Lighter
 * has on record. Unset while the account resolves. The next trade settles it
 * with one password prompt.
 */
export const usePerpsNeedsActivation = (): boolean | undefined => {
    const sdk = useAppSdk();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const { data: account, dataUpdatedAt } = usePerpsAccount();

    const { data } = useQuery<boolean, Error>(
        [QueryKey.perpsNeedsActivation, walletId, dataUpdatedAt],
        async () =>
            perpsAccountNeedsActivation(
                account!,
                cachedPerpsTradingKey(walletId!),
                await readPerpsStoredAccountIndex(sdk.storage, walletId!)
            ),
        { enabled: account !== undefined && walletId !== undefined, keepPreviousData: true }
    );
    return account === undefined ? undefined : data;
};

/**
 * Whether the active wallet has a Lighter account number saved after an owner
 * check, which is what an activation leaves behind. Unset while it reads.
 */
export const usePerpsHasStoredActivation = (): boolean | undefined => {
    const sdk = useAppSdk();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const { data } = useQuery<boolean, Error>(
        [QueryKey.perpsStoredAccount, walletId],
        async () => (await readPerpsStoredAccountIndex(sdk.storage, walletId!)) !== undefined,
        { enabled: walletId !== undefined }
    );
    return data;
};

/**
 * Saves the account number of a wallet that has none once its account turns
 * active and belongs to the address the seed derived at its deposit.
 */
export const usePerpsSettleStoredAccount = () => {
    const sdk = useAppSdk();
    const client = useQueryClient();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const { data: account } = usePerpsAccount();
    const hasStoredActivation = usePerpsHasStoredActivation();

    useEffect(() => {
        if (!walletId || !account || hasStoredActivation !== false) return;
        settlePerpsStoredAccountIndex({ storage: sdk.storage, walletId, state: account })
            .then(saved =>
                saved
                    ? client.invalidateQueries(
                          anyOfKeysParts(QueryKey.perpsStoredAccount, QueryKey.perpsNeedsActivation)
                      )
                    : undefined
            )
            .catch(() => undefined);
    }, [walletId, account, hasStoredActivation, sdk, client]);
};

/**
 * The account's free funds in USD: zero before it is active, unset while the
 * account resolves or the service cannot read them yet.
 */
export const perpsAvailableBalance = (
    account: PerpsAccountState | undefined
): BigNumber | undefined => {
    if (account === undefined) return undefined;
    if (account.kind !== 'active') return new BigNumber(0);
    return account.availableBalance === undefined
        ? undefined
        : new BigNumber(account.availableBalance);
};
