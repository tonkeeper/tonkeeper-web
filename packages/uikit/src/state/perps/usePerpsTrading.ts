import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    getPerpsAccountState,
    PerpsAccountState
} from '@tonkeeper/core/dist/service/perps/perpsAccount';
import {
    ensurePerpsTradingReady,
    PerpsTradingReadiness
} from '@tonkeeper/core/dist/service/perps/perpsAccountReadiness';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';
import { mintPerpsReadOnlyToken } from '@tonkeeper/core/dist/service/perps/perpsReadOnlyToken';
import { cachedPerpsTradingKey } from '@tonkeeper/core/dist/service/perps/perpsTradingKey';
import { readPerpsStoredAccountIndex } from '@tonkeeper/core/dist/service/perps/perpsWalletData';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import { createPerpsTradingService } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingFactory';
import { PerpsTradingService } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';

import { useAppSdk } from '../../hooks/appSdk';
import { useTranslation } from '../../hooks/translation';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';
import { notePerpsOperationSettled } from './perpsTradeStatus';
import { perpsTradingServices as services, perpsWalletMnemonic } from './perpsWalletCaches';

/** One readiness check per wallet at a time, so two sheets never ask for the password twice. */
const readiness = new Map<string, Promise<PerpsTradingReadiness>>();

/**
 * The active wallet's trading service, one per wallet for the whole app, and
 * `ensureTradingKey`, which makes the account ready to trade on this device:
 * it asks for the password when this session holds no key Lighter has on
 * record, and registers the key when Lighter holds none or another one. Unless
 * told it is not for a trade, it uses that same password for the fee approval
 * the first order needs, so the order asks for nothing more. A
 * failed registration says so in a toast; a closed prompt says nothing.
 * Orders are signed with that key only.
 */
export const usePerpsTrading = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const account = useActiveAccount();
    const credentials = multichainApiWalletCredentials(account);
    const walletId = credentials?.walletId;

    const mnemonic = useCallback(() => perpsWalletMnemonic(sdk, walletId!), [sdk, walletId]);

    const service = useQuery<PerpsTradingService, Error>(
        [QueryKey.perpsTradingService, walletId],
        () => {
            const known = services.get(walletId!);
            if (known) return known;
            const tradingKeyHex = async () => cachedPerpsTradingKey(walletId!);
            const created = createPerpsTradingService({
                wallet: credentials!,
                storage: sdk.storage,
                accountState: () => getPerpsAccountState(credentials!),
                tradingKeyHex,
                mnemonic,
                onSettled: (pending, succeeded, partlyFilled) =>
                    notePerpsOperationSettled(pending.operationId, succeeded, partlyFilled),
                reissueReadOnlyToken: async () => {
                    const state = await getPerpsAccountState(credentials!);
                    if (state.kind !== 'active') return false;
                    const stored = await readPerpsStoredAccountIndex(sdk.storage, walletId!);
                    if (stored === undefined || stored !== state.accountIndex) return false;
                    return mintPerpsReadOnlyToken({
                        api: createPerpsApi(credentials!),
                        accountIndex: BigInt(stored),
                        tradingKeyHex
                    });
                }
            }).catch(e => {
                services.delete(walletId!);
                throw e;
            });
            services.set(walletId!, created);
            return created;
        },
        { enabled: walletId !== undefined, staleTime: Infinity, cacheTime: Infinity }
    );

    const tradingService = service.data;
    const ensureTradingKey = useCallback(
        async ({ forTrade = true }: { forTrade?: boolean } = {}) => {
            const wallet = multichainApiWalletCredentials(account);
            if (!wallet) throw new Error('A multichain wallet is required');
            const id = wallet.walletId;
            let running = readiness.get(id);
            if (!running) {
                const opened: { seed?: string[] } = {};
                running = ensurePerpsTradingReady({
                    api: createPerpsApi(wallet),
                    storage: sdk.storage,
                    walletId: id,
                    // Read past the query cache: a refetch of the account query, as
                    // every recovery pass starts, cancels a fetch the cache shares.
                    accountState: async () => {
                        const state = await getPerpsAccountState(wallet);
                        queryClient.setQueryData<PerpsAccountState>(
                            [QueryKey.perpsAccount, id],
                            state
                        );
                        return state;
                    },
                    mnemonic: async () => {
                        opened.seed = await mnemonic();
                        return opened.seed;
                    }
                })
                    .then(
                        async outcome => {
                            if (forTrade && opened.seed) {
                                await tradingService
                                    ?.prepareTrading(opened.seed)
                                    .catch(() => undefined);
                            }
                            queryClient.invalidateQueries(
                                outcome === 'activated'
                                    ? anyOfKeysParts(
                                          QueryKey.perpsAccount,
                                          QueryKey.perpsPositions,
                                          QueryKey.perpsNeedsActivation,
                                          QueryKey.perpsStoredAccount
                                      )
                                    : anyOfKeysParts(QueryKey.perpsNeedsActivation)
                            );
                            return outcome;
                        },
                        async e => {
                            const error = await toPerpsTradingError(e);
                            if (error.kind !== 'activationCanceled') {
                                sdk.topMessage(t('perps_error_generic'));
                            }
                            throw error;
                        }
                    )
                    .finally(() => {
                        opened.seed = undefined;
                        readiness.delete(id);
                    });
                readiness.set(id, running);
            }
            return running;
        },
        [account, mnemonic, queryClient, sdk, t, tradingService]
    );

    return { service: service.data, serviceError: service.error, ensureTradingKey, walletId };
};
