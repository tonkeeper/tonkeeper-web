import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';
import {
    mintPerpsReadOnlyToken,
    PerpsReadOnlyToken
} from '@tonkeeper/core/dist/service/perps/perpsReadOnlyToken';
import {
    cachedPerpsTradingKey,
    perpsTradingKey
} from '@tonkeeper/core/dist/service/perps/perpsTradingKey';
import { readPerpsStoredAccountIndex } from '@tonkeeper/core/dist/service/perps/perpsWalletData';

import { useAppSdk } from '../../hooks/appSdk';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';
import { perpsReadOnlyTokens as readOnlyTokens, perpsWalletMnemonic } from './perpsWalletCaches';
import { usePerpsAccount } from './usePerpsAccount';

/** Wallets whose password was asked for a token this session; it is not asked again. */
const asked = new Set<string>();

/**
 * Has tk-perps mint the read-only token an active account lacks: without it
 * the service reads no free funds and no portfolio. The token is signed for
 * with the trading key, taken from this session when it was derived, or once
 * a session for the password.
 */
export const usePerpsReadOnlyTokenRepair = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const credentials = multichainApiWalletCredentials(account);
    const { data: state } = usePerpsAccount();
    const queryClient = useQueryClient();

    const walletId = credentials?.walletId;
    const accountIndex =
        state?.kind === 'active' && (!state.hasRoToken || state.availableBalance === undefined)
            ? state.accountIndex
            : undefined;

    useEffect(() => {
        if (!credentials || !walletId || accountIndex === undefined) return;

        const tradingKeyHex = async () => {
            const cached = cachedPerpsTradingKey(walletId);
            if (cached) return cached;
            if (asked.has(walletId)) return undefined;
            asked.add(walletId);
            return perpsTradingKey({
                walletId,
                mnemonic: () => perpsWalletMnemonic(sdk, walletId)
            });
        };

        let token = readOnlyTokens.get(walletId);
        if (!token) {
            token = new PerpsReadOnlyToken(async () => {
                const stored = await readPerpsStoredAccountIndex(sdk.storage, walletId);
                if (stored === undefined || stored !== accountIndex) return false;
                return mintPerpsReadOnlyToken({
                    api: createPerpsApi(credentials),
                    accountIndex: BigInt(stored),
                    tradingKeyHex
                });
            });
            readOnlyTokens.set(walletId, token);
        }
        token.issue().then(issued => {
            if (!issued) return;
            queryClient.invalidateQueries(
                anyOfKeysParts(QueryKey.perpsAccount, QueryKey.perpsPositions)
            );
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [walletId, accountIndex]);
};
