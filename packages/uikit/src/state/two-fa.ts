import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { anyOfKeysParts, QueryKey } from '../libs/queryKey';
import { useAppSdk } from '../hooks/appSdk';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { IAppSdk } from '@tonkeeper/core/dist/AppSdk';
import {
    useAccountsState,
    useActiveAccount,
    useActiveApi,
    useActiveConfig,
    useActiveWallet
} from './wallet';
import { AccountId, Account } from '@tonkeeper/core/dist/entries/account';
import { AuthApi, Configuration } from '@tonkeeper/core/dist/2faApi';
import { useCallback, useEffect, useMemo } from 'react';
import { useSignTonProof } from '../hooks/accountUtils';
import {
    TwoFAEncoder,
    TwoFASecurityState
} from '@tonkeeper/core/dist/service/ton-blockchain/encoder/two-fa-encoder';
import { assertUnreachable } from '@tonkeeper/core/dist/utils/types';
import { TonWalletStandard, WalletId, WalletVersion } from '@tonkeeper/core/dist/entries/wallet';
import { useNotifyErrorHandle, useToast } from '../hooks/useNotification';
import { useTranslation } from '../hooks/translation';
import { getMultisigSignerInfo } from './multisig';
import { FLAGGED_FEATURE, useIsFeatureEnabled } from './tonendpoint';
import { removeLastSlash } from '@tonkeeper/core/dist/utils/url';

export type TwoFATgBotBoundingWalletConfig = {
    status: 'tg-bot-bounding';
    authUrl: string;
    expiresAtUnixSeconds: number;
};

export type TwoFATgBotBoundedWalletConfig = {
    status: 'ready-for-deployment';
    botUrl: string;
};

export type TwoFAActiveWalletConfig = {
    status: 'active';
    botUrl: string;
    pluginAddress: string;
};

export type TwoFADisablingWalletConfig = {
    status: 'disabling';
    pluginAddress: string;
    willBeDisabledAtUnixSeconds: number;
};

export type TwoFAWalletConfig =
    | TwoFATgBotBoundingWalletConfig
    | TwoFATgBotBoundedWalletConfig
    | TwoFAActiveWalletConfig
    | TwoFADisablingWalletConfig
    | null;

const twoFaWalletConfigStorageKey = (walletId: string) =>
    AppKey.TWO_FA_WALLET_CONFIG + '::' + walletId;

// The wallet and the plugin change in separate transactions, so during a normal enable or
// removal one read can see the extension without the plugin. An orphan state is reported only
// once it has held for this long. Shared across hook instances: every observer of the query runs
// the same check.
const ORPHAN_CONFIRM_MS = 30_000;
const orphanSeenSince = new Map<string, { state: TwoFASecurityState; since: number }>();

const holdOrphanState = async (
    sdk: IAppSdk,
    queryClient: QueryClient,
    walletId: string,
    state: TwoFASecurityState
): Promise<TwoFASecurityState | 'pending'> => {
    if (state !== 'orphan_removable' && state !== 'orphan_blocked') {
        orphanSeenSince.delete(walletId);
        return state;
    }

    const now = Date.now();
    const seen = orphanSeenSince.get(walletId);
    const since = seen?.state === state ? seen.since : now;
    orphanSeenSince.set(walletId, { state, since });

    const storedConfig = await sdk.storage.get<TwoFAWalletConfig>(
        twoFaWalletConfigStorageKey(walletId)
    );
    const inTransition =
        storedConfig?.status === 'ready-for-deployment' ||
        storedConfig?.status === 'disabling' ||
        queryClient.getQueryData([QueryKey.twoFAActivationProcess, walletId]) === true ||
        queryClient.getQueryData([QueryKey.twoFARemovingProcess, walletId]) === true;

    return now - since >= ORPHAN_CONFIRM_MS && !inTransition ? state : 'pending';
};

export const useTwoFASecurityState = () => {
    const sdk = useAppSdk();
    const wallet = useActiveWallet() as TonWalletStandard;
    const account = useActiveAccount();
    const api = useActiveApi();
    const { servicePubKey } = useTwoFAServiceConfig();
    const queryClient = useQueryClient();

    const isSuitableAccount = account.type === 'mnemonic' || account.type === 'mam';
    const isW5 = wallet.version === WalletVersion.V5R1;

    return useQuery<TwoFASecurityState>(
        [QueryKey.twoFASecurityState, wallet.id, servicePubKey?.toString()],
        async () => {
            const state = await new TwoFAEncoder(api, wallet.rawAddress).getSecurityState({
                servicePubKey: requireTwoFAServicePubKey(servicePubKey),
                seedPubKey: BigInt('0x' + wallet.publicKey)
            });
            const held = await holdOrphanState(sdk, queryClient, wallet.id, state);
            return held === 'pending' ? 'ok' : held;
        },
        {
            enabled: isSuitableAccount && isW5 && servicePubKey !== undefined,
            refetchInterval: 10000
        }
    );
};

export type TwoFAGuardState = Exclude<TwoFASecurityState, 'ok' | 'unavailable'>;

/**
 * Checks each eligible wallet on its first open in an app launch, and again whenever the
 * wallet's queries are invalidated (a sent transaction, a wallet data refresh): another app
 * holding the same seed can still add an extension to a wallet found safe earlier. A wallet in
 * a dangerous state is read again every few seconds until the state clears.
 *
 * The first read is the wallet's extension list only; the plugin is read only when its address
 * is in that list, so almost every wallet costs one request.
 */
export const useTwoFASecurityGuard = () => {
    const sdk = useAppSdk();
    const wallet = useActiveWallet() as TonWalletStandard;
    const account = useActiveAccount();
    const api = useActiveApi();
    const { servicePubKey } = useTwoFAServiceConfig();
    const queryClient = useQueryClient();

    const isSuitableAccount = account.type === 'mnemonic' || account.type === 'mam';
    const isW5 = wallet.version === WalletVersion.V5R1;

    return useQuery<TwoFAGuardState | 'ok' | 'pending'>(
        [QueryKey.twoFASecurityGuard, wallet.id, servicePubKey?.toString()],
        async () => {
            const encoder = new TwoFAEncoder(api, wallet.rawAddress);
            let state: TwoFASecurityState = 'ok';
            if (await encoder.isPluginInWalletExtensions()) {
                state = await encoder.getSecurityState({
                    servicePubKey: requireTwoFAServicePubKey(servicePubKey),
                    seedPubKey: BigInt('0x' + wallet.publicKey)
                });
            }

            const held = await holdOrphanState(sdk, queryClient, wallet.id, state);
            return held === 'unavailable' ? 'ok' : held;
        },
        {
            enabled: isSuitableAccount && isW5 && servicePubKey !== undefined,
            refetchInterval: data => (data && data !== 'ok' ? 10000 : false),
            refetchOnWindowFocus: false,
            staleTime: Infinity,
            cacheTime: Infinity
        }
    );
};

export const useOnForeignTwoFAPlugin = () => {
    const toast = useToast();
    const { t } = useTranslation();
    const queryClient = useQueryClient();

    return useCallback(async () => {
        toast(t('two_fa_security_unavailable_title'));
        await queryClient.invalidateQueries([QueryKey.twoFASecurityState]);
        await queryClient.invalidateQueries([QueryKey.twoFAWalletConfig]);
    }, [toast, t, queryClient]);
};

export const useCanViewTwoFA = () => {
    const isEnabled = useIsFeatureEnabled(FLAGGED_FEATURE.TWO_FA);
    const { data } = useTwoFAWalletConfig();
    const { data: securityState } = useTwoFASecurityState();
    const account = useActiveAccount();

    const isSuitableAccount = account.type === 'mnemonic' || account.type === 'mam';

    const isW5 =
        (account.activeTonWallet as Partial<TonWalletStandard>)?.version === WalletVersion.V5R1;
    const isCompromised = securityState !== undefined && securityState !== 'ok';
    return (isEnabled && isSuitableAccount && isW5) || data?.status === 'active' || isCompromised;
};

export const useTwoFAApi = () => {
    const config = useTwoFAServiceConfig();
    return useMemo(() => {
        return new Configuration({
            basePath: removeLastSlash(config.baseUrl)
        });
    }, [config.baseUrl]);
};

/**
 * Read by hooks mounted on every screen (senders, the 2FA confirm modal), so a
 * boot config without the 2FA keys must not throw during render. Only the
 * plugin install needs the key; it fails there via `requireTwoFAServicePubKey`.
 */
export const useTwoFAServiceConfig = () => {
    const config = useActiveConfig();

    return useMemo(() => {
        const publicKey = config['2fa_public_key'];

        return {
            baseUrl: config['2fa_api_url'] ?? '',
            servicePubKey: publicKey ? BigInt('0x' + publicKey) : undefined,
            confirmMessageTGTtlSeconds: config['2fa_tg_confirm_send_message_ttl_seconds'],
            confirmConnectionTGTtlSeconds: config['2fa_tg_linked_ttl_seconds'],
            botUrl: config['2fa_bot_url'] ?? ''
        };
    }, [config]);
};

export const requireTwoFAServicePubKey = (servicePubKey: bigint | undefined): bigint => {
    if (servicePubKey === undefined) {
        throw new Error('2fa_public_key not found');
    }
    return servicePubKey;
};

export const useTwoFAWalletConfigMayBeOfMultisigHost = () => {
    const accounts = useAccountsState();
    const activeAccount = useActiveAccount();
    let multisigSignerInfo;
    try {
        if (activeAccount.type !== 'ton-multisig') {
            multisigSignerInfo = null;
        } else {
            multisigSignerInfo = getMultisigSignerInfo(accounts, activeAccount);
        }
    } catch (e) {
        multisigSignerInfo = null;
    }

    return useTwoFAWalletConfig(
        multisigSignerInfo
            ? {
                  account: multisigSignerInfo.signerAccount,
                  walletId: multisigSignerInfo.signerWallet.id
              }
            : undefined
    );
};

export const useTwoFAWalletConfig = (options?: { account?: Account; walletId?: WalletId }) => {
    const sdk = useAppSdk();
    const activeAccount = useActiveAccount();
    const account = options?.account ?? activeAccount;

    const wallet = (
        options?.walletId ? account.getTonWallet(options.walletId)! : account.activeTonWallet
    ) as TonWalletStandard;

    const twoFAApi = useTwoFAApi();
    const api = useActiveApi();

    const isSuitableAccount = account.type === 'mnemonic' || account.type === 'mam';
    const serviceConfig = useTwoFAServiceConfig();

    const isEnabled = isSuitableAccount && wallet.version === WalletVersion.V5R1;

    const query = useQuery<TwoFAWalletConfig>(
        [QueryKey.twoFAWalletConfig, wallet.id],
        async () => {
            const twoFAEncoder = new TwoFAEncoder(api, wallet.rawAddress);
            const twoFAState = await new TwoFAEncoder(api, wallet.rawAddress).getPluginState();

            let config = await sdk.storage.get<TwoFAWalletConfig>(
                twoFaWalletConfigStorageKey(wallet.id)
            );
            const originalConfigStatus = config?.status;

            if (twoFAState.type !== 'not_exist') {
                // Without the service key the plugin keys cannot be checked, and an unchecked
                // plugin is not trusted. The stored config is kept for when the key is back.
                if (serviceConfig.servicePubKey === undefined) {
                    return null;
                }
                const keys = await twoFAEncoder.checkPluginKeys({
                    servicePubKey: serviceConfig.servicePubKey,
                    seedPubKey: BigInt('0x' + wallet.publicKey)
                });

                if (keys === 'foreign') {
                    if (config?.status === 'active' || config?.status === 'disabling') {
                        await sdk.storage.set(twoFaWalletConfigStorageKey(wallet.id), null);
                    }
                    return null;
                }
            }

            if (twoFAState.type === 'active') {
                config = {
                    status: 'active',
                    pluginAddress: twoFAEncoder.pluginAddress.toRawString(),
                    botUrl: serviceConfig.botUrl
                };
                await sdk.storage.set(twoFaWalletConfigStorageKey(wallet.id), config);
                return config;
            }

            if (twoFAState.type === 'deactivating') {
                config = {
                    status: 'disabling',
                    pluginAddress: twoFAEncoder.pluginAddress.toRawString(),
                    willBeDisabledAtUnixSeconds: twoFAState.willBeDisabledAtUnixSeconds
                };

                await sdk.storage.set(twoFaWalletConfigStorageKey(wallet.id), config);
                return config;
            }

            if (twoFAState.type !== 'not_exist') {
                assertUnreachable(twoFAState);
            }

            if (config?.status === 'active' || config?.status === 'disabling') {
                config = null;
            }

            if (
                config?.status === 'tg-bot-bounding' &&
                config.expiresAtUnixSeconds < Date.now() / 1000
            ) {
                config = null;
            }

            if (config?.status === 'tg-bot-bounding') {
                try {
                    const result = await new AuthApi(twoFAApi).existsExtension({
                        existsExtensionRequest: {
                            wallet: wallet.rawAddress
                        }
                    });

                    if (result.ok) {
                        config = {
                            status: 'ready-for-deployment',
                            botUrl: authUrlToBotUrl(config.authUrl)
                        };
                    }
                } catch (e) {
                    console.error(e);
                }
            }

            if (config?.status !== originalConfigStatus) {
                await sdk.storage.set(twoFaWalletConfigStorageKey(wallet.id), config);
            }

            return config;
        },
        {
            //  keepPreviousData: true,
            enabled: isEnabled,
            refetchInterval: d =>
                d?.status === 'tg-bot-bounding' || d?.status === 'ready-for-deployment'
                    ? 1000
                    : d?.status === 'disabling' || d?.status === 'active'
                    ? 10000
                    : false
        }
    );

    return {
        ...query,
        isEnabled
    };
};

const authUrlToBotUrl = (authUrl: string) => {
    const u = new URL(authUrl);
    return u.origin + u.pathname;
};

export const useMutateTwoFAWalletConfig = () => {
    const sdk = useAppSdk();
    const wallet = useActiveWallet();
    const client = useQueryClient();

    return useMutation(async (newConfig: Partial<TwoFAWalletConfig>) => {
        const config =
            (await sdk.storage.get<TwoFAWalletConfig>(twoFaWalletConfigStorageKey(wallet.id))) ||
            {};
        await sdk.storage.set(twoFaWalletConfigStorageKey(wallet.id), { ...config, ...newConfig });
        await client.invalidateQueries(anyOfKeysParts(QueryKey.twoFAWalletConfig));
    });
};

export const useRemoveAccountTwoFAData = () => {
    const sdk = useAppSdk();
    const accounts = useAccountsState();

    return useMutation(async (accountId: AccountId) => {
        const account = accounts.find(item => item.id === accountId);
        if (!account) {
            return;
        }
        for (const wallet of account.allTonWallets) {
            await sdk.storage.delete(twoFaWalletConfigStorageKey(wallet.id));
        }
    });
};

export const useGetBoundingTwoFABotLink = (options?: { forReconnect?: boolean }) => {
    const twoFAApi = useTwoFAApi();
    const { mutateAsync: signTonProof } = useSignTonProof();
    const address = useActiveWallet().rawAddress;
    const toast = useToast();
    const { t } = useTranslation();
    const notifyError = useNotifyErrorHandle();

    return useMutation<string>(async () => {
        try {
            const { payload } = await new AuthApi(twoFAApi).getPayload();
            const origin = 'tonkeeper';

            const { timestamp, signature, stateInit, domain } = await signTonProof({
                origin,
                payload
            });

            let res;
            if (options?.forReconnect) {
                res = await new AuthApi(twoFAApi).reConnect({
                    connectRequest: {
                        address,
                        proof: {
                            timestamp,
                            stateInit,
                            domain: domain.value,
                            payload,
                            signature
                        }
                    }
                });
            } else {
                res = await new AuthApi(twoFAApi).connect({
                    connectRequest: {
                        address,
                        proof: {
                            timestamp,
                            stateInit,
                            domain: domain.value,
                            payload,
                            signature
                        }
                    }
                });
            }

            return res.url;
        } catch (e) {
            try {
                await notifyError(e);
            } catch {
                toast(t('please_try_again_later'));
            }
            throw e;
        }
    });
};

export const useBoundTwoFABot = () => {
    const client = useQueryClient();
    const { mutateAsync } = useMutateTwoFAWalletConfig();
    const serviceConfig = useTwoFAServiceConfig();
    const { mutateAsync: getLink } = useGetBoundingTwoFABotLink();

    return useMutation<string>(async () => {
        const authUrl = await getLink();

        await mutateAsync({
            status: 'tg-bot-bounding',
            authUrl,
            expiresAtUnixSeconds:
                Math.round(Date.now() / 1000) + serviceConfig.confirmConnectionTGTtlSeconds
        });
        await client.invalidateQueries([QueryKey.twoFAWalletConfig]);

        return authUrl;
    });
};

export const useIsTwoFAActivationProcess = () => {
    const wallet = useActiveWallet();
    const { data: config } = useTwoFAWalletConfig();

    return useQuery([QueryKey.twoFAActivationProcess, wallet.id], () => false, {
        initialData: false,
        enabled: config?.status === 'active'
    });
};

export const useIsTwoFARemovingProcess = () => {
    const wallet = useActiveWallet();
    const { data: config } = useTwoFAWalletConfig();
    const queryClient = useQueryClient();

    useEffect(() => {
        if (
            config === null &&
            queryClient.getQueryData([QueryKey.twoFARemovingProcess, wallet.id])
        ) {
            queryClient.setQueryData([QueryKey.twoFARemovingProcess, wallet.id], false);
        }
    }, [config, wallet.id, queryClient]);

    return useQuery(
        [QueryKey.twoFARemovingProcess, wallet.id],
        ctx => queryClient.getQueryData(ctx.queryKey),
        {
            initialData: false
        }
    );
};

export const useIsTwoFACancelRecoveryProcess = () => {
    const wallet = useActiveWallet();
    const { data: config } = useTwoFAWalletConfig();

    return useQuery([QueryKey.twoFACancellRecoveryProcess, wallet.id], () => false, {
        initialData: false,
        enabled: config?.status !== 'disabling'
    });
};
