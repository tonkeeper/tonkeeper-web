import { useEffect } from 'react';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { perpsTradingSession } from '@tonkeeper/core/dist/service/perps/perpsAccountSession';
import { ensurePerpsPlusTier } from '@tonkeeper/core/dist/service/perps/perpsAccountTier';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';
import { mintPerpsReadOnlyToken } from '@tonkeeper/core/dist/service/perps/perpsReadOnlyToken';
import { cachedPerpsTradingKey } from '@tonkeeper/core/dist/service/perps/perpsTradingKey';
import { readPerpsStoredAccountIndex } from '@tonkeeper/core/dist/service/perps/perpsWalletData';

import { useAppSdk } from '../../hooks/appSdk';
import { useActiveAccount } from '../wallet';
import { usePerpsAccount } from './usePerpsAccount';

/**
 * Moves the active account to the Lighter tier that pays the integrator fee
 * each time it resolves, so an account activated before this existed is
 * caught up when Perps opens. Only with a trading key this session already
 * holds: the read-only token it may need is minted with that key too, never
 * through the token repair, which can ask for the password.
 */
export const usePerpsAccountTier = () => {
    const sdk = useAppSdk();
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const { data: state, dataUpdatedAt } = usePerpsAccount();
    const walletId = credentials?.walletId;
    const accountIndex = state?.kind === 'active' ? state.accountIndex : undefined;

    useEffect(() => {
        if (!credentials || !walletId || !state || accountIndex === undefined) return;
        const tradingKeyHex = cachedPerpsTradingKey(walletId);
        readPerpsStoredAccountIndex(sdk.storage, walletId)
            .then(stored => perpsTradingSession(state, tradingKeyHex, stored))
            .then(session => {
                if (!session) return;
                const api = createPerpsApi(credentials);
                return ensurePerpsPlusTier({
                    api,
                    accountIndex: session.accountIndex,
                    trigger: 'resolve',
                    tradingKeyHex,
                    reissueReadOnlyToken: () =>
                        mintPerpsReadOnlyToken({
                            api,
                            accountIndex: session.accountIndex,
                            tradingKeyHex: async () => cachedPerpsTradingKey(walletId)
                        })
                });
            })
            .catch(() => undefined);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [walletId, accountIndex, dataUpdatedAt]);
};
