import { useMemo, useRef } from 'react';
import {
    QueryClient,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient
} from '@tanstack/react-query';

import {
    buildCrossSwapQuoteRequest,
    createCrossSwapQuote,
    CrossSwapApprovalMode,
    crossSwapQuoteRefreshDelay,
    CROSS_SWAP_QUOTE_RETRY_MS,
    fetchCrossSwapConfig,
    isPairNotAllowedError,
    prepareCrossSwapRoute
} from '@tonkeeper/core/dist/swapsApi';
import type {
    CrossSwapAsset,
    CrossSwapConfig,
    CrossSwapDefaultPair,
    CrossSwapPrepared,
    CrossSwapQuoteRequest,
    CrossSwapQuoteV3,
    CrossSwapQuotedRoute
} from '@tonkeeper/core/dist/swapsApi';
import {
    crossSwapAssetOf,
    isChainKitSwapAsset,
    MultichainSwapWalletAddresses,
    swapWalletAddress
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import {
    estimateMultichainSwap,
    executeMultichainSwap,
    MultichainSwapEstimation,
    SwapFeeRepricedError
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapExecution';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    getMultichainWalletAssets,
    isForeignAccountAsset,
    multichainOwnedAccountTypes,
    MultichainWalletAsset
} from '@tonkeeper/core/dist/service/multichainWalletService';
import { getAssetDetails } from '@tonkeeper/core/dist/service/tradingService';
import { ResponseError } from '@tonkeeper/core/dist/tradingApiGenerated';
import type { Account } from '@tonkeeper/core/dist/entries/account';
import { isBroadcastOutcomeUnknown } from '@tonkeeper/core/dist/utils/broadcastOutcome';

import { useAppSdk } from '../../../hooks/appSdk';
import { useAnalyticsTrack } from '../../../hooks/analytics';
import { runSwapRedOperation, toSwapAnalyticsAssetId } from '../../../hooks/analytics/swap';
import { anyOfKeysParts, QueryKey } from '../../../libs/queryKey';
import { registerPendingActivity, schedulePostBroadcastRefresh } from '../transfer/pendingActivity';
import { getAccountSecret } from '../../mnemonic';
import { useUserFiat } from '../../fiat';
import { useSwapsConfig } from '../../swap/useSwapsConfig';
import { useActiveAccount } from '../../wallet';

export const useMultichainSwapAddresses = (): MultichainSwapWalletAddresses | undefined => {
    const account = useActiveAccount();
    return useMemo(() => {
        if (account.type !== 'multichain') return undefined;
        const evm = account.getWalletByChain('evm');
        const btc = account.getWalletByChain('btc');
        const tron = account.getWalletByChain('tron');
        if (!evm || !btc || !tron) return undefined;
        return {
            ton: account.activeTonWallet.rawAddress,
            evm: evm.rawAddress,
            btc: btc.rawAddress,
            tron: tron.rawAddress,
            sol: account.getWalletByChain('sol')?.rawAddress
        };
    }, [account]);
};

const isSwappableHere = (
    asset: CrossSwapAsset,
    addresses: MultichainSwapWalletAddresses | undefined
): boolean => {
    if (!isChainKitSwapAsset(asset)) return false;
    try {
        return !!addresses && !!swapWalletAddress(asset.chainId, addresses);
    } catch {
        return false;
    }
};

const SWAP_PICKER_PAGE_SIZE = 50;

export type SwapPickerSide = 'source' | 'destination';

export interface SwapPickerAsset {
    asset: CrossSwapAsset;
    /** The wallet's row for it: balance and price, also for assets the wallet has never held. */
    walletAsset: MultichainWalletAsset;
}

/**
 * Picker rows: the wallet's assets carrying the `swap` capability, in the
 * backend's order and paged by its cursor, as the native pickers list them.
 * The source side lists only what the wallet can spend; the destination side
 * lists every swappable asset, hidden and never-held ones included. Rows of
 * TON versions the account does not hold, and of chains this wallet cannot
 * swap on, are left out.
 */
export const useSwapPickerAssets = (args: {
    side: SwapPickerSide;
    search: string;
    chain?: string;
    enabled: boolean;
}) => {
    const account = useActiveAccount();
    const fiat = useUserFiat();
    const addresses = useMultichainSwapAddresses();
    const credentials = multichainApiWalletCredentials(account);
    const walletId = credentials?.walletId;
    const ownedAccountTypes = useMemo(
        () => (account.type === 'multichain' ? multichainOwnedAccountTypes(account) : {}),
        [account]
    );

    const query = useInfiniteQuery(
        [QueryKey.crossSwapAssets, walletId, fiat, args.side, args.search, args.chain],
        ({ pageParam }) =>
            getMultichainWalletAssets({
                walletId: walletId!,
                walletAuthKey: credentials?.walletAuthKey,
                currency: fiat,
                capabilities: ['swap'],
                chain: args.chain,
                search: args.search || undefined,
                ...(args.side === 'source'
                    ? { availableOnly: true }
                    : { showHidden: true, showAll: true }),
                limit: SWAP_PICKER_PAGE_SIZE,
                cursor: pageParam as string | undefined
            }),
        {
            enabled: args.enabled && !!walletId && !!addresses,
            getNextPageParam: last => last.nextCursor || undefined,
            keepPreviousData: true,
            refetchOnWindowFocus: false,
            staleTime: 60_000,
            retry: false
        }
    );

    const assets = useMemo<SwapPickerAsset[] | undefined>(() => {
        // The wallet-assets call needs a format-2 id; without one the picker is
        // empty rather than loading forever.
        if (!walletId) return [];
        if (!query.data) return undefined;
        const seen = new Set<string>();
        const rows: SwapPickerAsset[] = [];
        for (const walletAsset of query.data.pages.flatMap(page => page.assets)) {
            if (isForeignAccountAsset(walletAsset, ownedAccountTypes)) continue;
            if (seen.has(walletAsset.assetId)) continue;
            const asset = crossSwapAssetOf(walletAsset, walletAsset.swapAggregators);
            if (!isSwappableHere(asset, addresses)) continue;
            seen.add(walletAsset.assetId);
            rows.push({ asset, walletAsset });
        }
        return rows;
    }, [walletId, query.data, ownedAccountTypes, addresses]);

    return { ...query, assets };
};

/**
 * An asset an opener names, checked the way the native apps check it: the
 * trading asset details must carry the `swap` capability and this wallet
 * must hold an address on its chain. `null` when either fails or the trading
 * backend does not know the asset.
 */
export const useSwappableAsset = (assetId: string | undefined) => {
    const fiat = useUserFiat();
    const addresses = useMultichainSwapAddresses();
    return useQuery<CrossSwapAsset | null, Error>(
        [QueryKey.crossSwapAsset, assetId, fiat, addresses],
        async () => {
            let details;
            try {
                details = await getAssetDetails({ assetId: assetId!, currency: fiat });
            } catch (e) {
                if (e instanceof ResponseError && e.response.status === 404) return null;
                throw e;
            }
            if (!details.capabilities?.capabilities.includes('swap')) return null;
            const asset = crossSwapAssetOf(details.asset, details.capabilities.swapAggregators);
            return isSwappableHere(asset, addresses) ? asset : null;
        },
        {
            enabled: !!addresses && !!assetId,
            staleTime: 5 * 60_000,
            retry: false
        }
    );
};

export interface CrossSwapPairSelection {
    fromAssetId?: string;
    toAssetId?: string;
}

/**
 * The backend-chosen opening pair, with one side optionally pinned to the
 * asset the user tapped. `null` when either side can't be swapped from this
 * wallet, so the form falls back to its local defaults. Pass `undefined`
 * while the pinned side is still being resolved.
 */
export interface WalletCrossSwapConfig extends Omit<CrossSwapConfig, 'defaultPair'> {
    /** `null` when the backend's pair has a side this wallet cannot swap. */
    defaultPair: CrossSwapDefaultPair | null;
}

export const useCrossSwapConfig = (selection: CrossSwapPairSelection | undefined) => {
    const { baseUrl, queryParams } = useSwapsConfig();
    const addresses = useMultichainSwapAddresses();
    const account = useActiveAccount();
    const walletId = multichainApiWalletCredentials(account)?.walletId;
    return useQuery<WalletCrossSwapConfig, Error>(
        [QueryKey.crossSwapConfig, baseUrl, queryParams, walletId, selection],
        async () => {
            const config = await fetchCrossSwapConfig(baseUrl, walletId!, selection!, queryParams);
            const pair = config.defaultPair;
            return {
                ...config,
                defaultPair:
                    isSwappableHere(pair.sourceAsset, addresses) &&
                    isSwappableHere(pair.destinationAsset, addresses)
                        ? pair
                        : null
            };
        },
        {
            enabled: !!baseUrl && !!addresses && !!walletId && !!selection,
            staleTime: 60_000,
            retry: false
        }
    );
};

export interface CrossSwapQuoteArgs {
    sourceAsset: CrossSwapAsset | undefined;
    destinationAsset: CrossSwapAsset | undefined;
    /** The amount to pay, in base units, when it is the typed side. */
    sourceAmount?: string;
    /** The amount to receive, in base units, when it is the typed side; takes the place of `sourceAmount`. */
    destinationAmount?: string;
    slippageBps: number;
    /**
     * The amount is the MAX fill. It lets an aggregator that takes its fee out
     * of the source amount quote the whole balance rather than fail on it.
     */
    isMax?: boolean;
    /** Freeze the quote (no fetch, no refresh) — e.g. while the swap is being sent. */
    paused?: boolean;
}

export const useCrossSwapQuote = (args: CrossSwapQuoteArgs) => {
    const { baseUrl, queryParams } = useSwapsConfig();
    const sdk = useAppSdk();
    const addresses = useMultichainSwapAddresses();
    const account = useActiveAccount();
    const walletId = multichainApiWalletCredentials(account)?.walletId;
    const request = useMemo<CrossSwapQuoteRequest | undefined>(() => {
        if (!addresses || !args.sourceAsset || !args.destinationAsset) return undefined;
        return buildCrossSwapQuoteRequest({
            sourceAsset: args.sourceAsset,
            destinationAsset: args.destinationAsset,
            senderAddress: swapWalletAddress(args.sourceAsset.chainId, addresses),
            recipientAddress: swapWalletAddress(args.destinationAsset.chainId, addresses),
            slippageBps: args.slippageBps,
            sourceAmount: args.sourceAmount,
            destinationAmount: args.destinationAmount,
            isMax: args.isMax
        });
    }, [addresses, args]);
    const track = useAnalyticsTrack();
    // The background refresh of a request that was already priced is not a
    // new attempt: as on the native apps, one quote operation covers one
    // request the user made, settled by its first answer.
    const pricedRequestKey = useRef<string>();

    return useQuery<CrossSwapQuoteV3, Error>(
        [QueryKey.crossSwapQuote, baseUrl, walletId, request],
        context => {
            const fetchQuote = async () =>
                createCrossSwapQuote(
                    baseUrl,
                    request!,
                    queryParams,
                    walletId,
                    await sdk.userIdentity.getPersistentUserId()
                );
            const requestKey = JSON.stringify(context.queryKey);
            if (pricedRequestKey.current === requestKey) return fetchQuote();
            return runSwapRedOperation(
                track,
                {
                    operation: 'quote',
                    errorType: 'native_swap',
                    // Read only for a tracked request: reading the signal
                    // makes react-query drop a request nothing waits for.
                    signal: context.signal,
                    metadata: {
                        from_asset: toSwapAnalyticsAssetId(request!.sourceAsset),
                        to_asset: toSwapAnalyticsAssetId(request!.destinationAsset),
                        from_amount: request!.sourceAmount,
                        is_max: request!.isMax
                    }
                },
                async () => {
                    const quote = await fetchQuote();
                    pricedRequestKey.current = requestKey;
                    return quote;
                }
            );
        },
        {
            enabled:
                !args.paused &&
                !!baseUrl &&
                !!request &&
                (request.sourceAmount ?? request.destinationAmount) !== '0',
            keepPreviousData: true,
            refetchInterval: (data, query) =>
                args.paused || isPairNotAllowedError(query.state.error)
                    ? false
                    : query.state.status === 'error' && data
                    ? CROSS_SWAP_QUOTE_RETRY_MS
                    : crossSwapQuoteRefreshDelay(data, query.state.dataUpdatedAt),
            // The interval skips its ticks while the tab is hidden, so a quote
            // that aged past one interval meanwhile is renewed on return
            // rather than up to a full interval later.
            refetchOnWindowFocus: query => {
                const { data, dataUpdatedAt, errorUpdatedAt } = query.state;
                const delay = crossSwapQuoteRefreshDelay(data, dataUpdatedAt);
                return (
                    delay !== false && Date.now() - Math.max(dataUpdatedAt, errorUpdatedAt) >= delay
                );
            },
            retry: false
        }
    );
};

/** The operation a route is signed as, for the approval mode and fee payer the user picked. */
export const usePrepareCrossSwap = (
    route: CrossSwapQuotedRoute | undefined,
    approvalMode: (typeof CrossSwapApprovalMode)[keyof typeof CrossSwapApprovalMode],
    enabled: boolean,
    batteryPaysGas = false
) => {
    const { baseUrl, queryParams } = useSwapsConfig();
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const walletId = multichainApiWalletCredentials(account)?.walletId;
    return useQuery<CrossSwapPrepared, Error>(
        [
            QueryKey.crossSwapPrepare,
            baseUrl,
            walletId,
            route?.routeId,
            approvalMode,
            batteryPaysGas
        ],
        async () =>
            prepareCrossSwapRoute(
                baseUrl,
                route!.routeId,
                approvalMode,
                queryParams,
                walletId,
                await sdk.userIdentity.getPersistentUserId(),
                batteryPaysGas
            ),
        { enabled: enabled && !!baseUrl && !!route, retry: false }
    );
};

/**
 * The key chain-kit emulates a TON payload with. Without it chain-kit prices
 * a TON swap at a flat transfer fee; other chains need none to estimate.
 */
export const useSwapSourcePublicKey = (source: CrossSwapAsset | undefined): string | undefined => {
    const account = useActiveAccount();
    if (!source || account.type !== 'multichain') return undefined;
    return source.chainId.split('/')[0] === 'ton' ? account.activeTonWallet.publicKey : undefined;
};

export const useEstimateCrossSwap = (args: {
    sourceAsset: CrossSwapAsset | undefined;
    destinationAsset: CrossSwapAsset | undefined;
    route: CrossSwapQuotedRoute | undefined;
    prepared: CrossSwapPrepared | undefined;
    unlimitedApproval: boolean;
    /** The most of the source asset, in base units, the user agreed to pay. */
    spendLimit: bigint | undefined;
    isMax: boolean;
    enabled: boolean;
}) => {
    const addresses = useMultichainSwapAddresses();
    const track = useAnalyticsTrack();
    const publicKeyHex = useSwapSourcePublicKey(args.sourceAsset);
    return useQuery<MultichainSwapEstimation, Error>(
        [
            QueryKey.estimate,
            'cross-swap',
            args.prepared?.routeId,
            args.prepared?.operation.payloads.map(p => p.id).join(','),
            args.route,
            args.unlimitedApproval,
            args.spendLimit?.toString(),
            args.isMax,
            publicKeyHex
        ],
        ({ signal }) =>
            runSwapRedOperation(
                track,
                {
                    operation: 'emulate',
                    errorType: 'fee_calculation_failed',
                    signal,
                    metadata: {
                        from_asset: toSwapAnalyticsAssetId(args.sourceAsset!.assetId),
                        to_asset: toSwapAnalyticsAssetId(args.destinationAsset!.assetId),
                        provider: args.route!.aggregator,
                        fee_paid_in: 'coin'
                    },
                    // The flat default fee that stands in for a failed estimate
                    // is not shown as a fee, so the screen treats it as a failure.
                    failureOf: estimation =>
                        estimation.estimated
                            ? undefined
                            : {
                                  type: 'fee_calculation_failed',
                                  message: 'Fee estimate unavailable'
                              }
                },
                () =>
                    estimateMultichainSwap(
                        {
                            sourceAsset: args.sourceAsset!,
                            destinationAsset: args.destinationAsset!,
                            sourceAddress: swapWalletAddress(args.sourceAsset!.chainId, addresses!),
                            destinationAddress: swapWalletAddress(
                                args.destinationAsset!.chainId,
                                addresses!
                            ),
                            prepared: args.prepared!,
                            route: args.route!,
                            unlimitedApproval: args.unlimitedApproval,
                            spendLimit: args.spendLimit!,
                            isMax: args.isMax
                        },
                        publicKeyHex
                    )
            ),
        {
            enabled:
                args.enabled &&
                !!addresses &&
                !!args.sourceAsset &&
                !!args.destinationAsset &&
                !!args.route &&
                !!args.prepared &&
                args.spendLimit !== undefined,
            retry: false
        }
    );
};

/**
 * Files the broadcast legs of a swap as pending history rows. Not awaited by
 * callers: the report must not delay or fail the swap result; history
 * refreshes once it lands. The route is the only party that knows both
 * legs' base-unit amounts before the swap is indexed, and the signing
 * address files the row under the right wallet on chains with several.
 * The route ids let the backend settle the swap directly, from the swap
 * backend by `route_id` and from the aggregator by `provider_route_id`,
 * instead of waiting for the aggregator's webhook. A prepare call can mint
 * the aggregator's id anew, so the prepared one wins over the quote's.
 */
export const reportPendingSwap = (
    client: QueryClient,
    account: Account,
    args: {
        sourceAsset: CrossSwapAsset;
        destinationAsset: CrossSwapAsset;
        sourceAddress: string;
        /** Swap-backend id of the prepared route the broadcast payloads came from. */
        routeId: string;
        /** The aggregator's id of the prepared route, when the prepare minted one. */
        providerRouteId?: string;
        route?: CrossSwapQuotedRoute;
        hashes: string[];
    }
): void => {
    const providerRouteId = args.providerRouteId ?? args.route?.providerRouteId;
    const credentials = multichainApiWalletCredentials(account);
    const { assetId } = args.sourceAsset;
    void Promise.all(
        args.hashes.map((hash, index) => {
            // Only the last transaction is the swap; the ones before it approve the token.
            if (index < args.hashes.length - 1) {
                return registerPendingActivity({
                    credentials,
                    assetId,
                    txHash: hash,
                    activityType: 'contract_call'
                });
            }
            return registerPendingActivity({
                credentials,
                assetId,
                txHash: hash,
                activityType: 'swap',
                payload: {
                    from_asset_id: args.sourceAsset.assetId,
                    to_asset_id: args.destinationAsset.assetId,
                    from_address: args.sourceAddress,
                    route_id: args.routeId,
                    ...(args.route?.aggregator && { aggregator: args.route.aggregator }),
                    ...(providerRouteId && { provider_route_id: providerRouteId }),
                    ...(args.route?.sourceAmount && { from_amount: args.route.sourceAmount }),
                    ...(args.route?.estimatedDestinationAmount && {
                        to_amount: args.route.estimatedDestinationAmount
                    })
                }
            });
        })
    ).then(() => client.invalidateQueries(anyOfKeysParts(QueryKey.multichainActivity)));
};

export const useExecuteCrossSwap = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const addresses = useMultichainSwapAddresses();
    const client = useQueryClient();

    return useMutation<
        { hashes: string[] },
        Error,
        {
            sourceAsset: CrossSwapAsset;
            destinationAsset: CrossSwapAsset;
            prepared: CrossSwapPrepared;
            /** The quoted route the user confirmed and the prepare came from. */
            route: CrossSwapQuotedRoute;
            unlimitedApproval: boolean;
            /** The most of the source asset, in base units, the user agreed to pay. */
            spendLimit: bigint;
            isMax?: boolean;
            /** The fee on screen when the swap was sent, in its smallest unit; a higher one at signing is not signed. */
            confirmedFee: bigint;
        }
    >(async args => {
        if (!addresses || account.type !== 'multichain') {
            throw new Error('A multichain wallet is required');
        }
        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('Multichain swap requires a mnemonic account');
        }
        const sourceAddress = swapWalletAddress(args.sourceAsset.chainId, addresses);
        let result;
        try {
            result = await executeMultichainSwap({
                ...args,
                sourceAddress,
                destinationAddress: swapWalletAddress(args.destinationAsset.chainId, addresses),
                mnemonic: secret.mnemonic
            });
        } catch (error) {
            if (error instanceof SwapFeeRepricedError) {
                void client.invalidateQueries(anyOfKeysParts(QueryKey.estimate));
            }
            if (isBroadcastOutcomeUnknown(error)) schedulePostBroadcastRefresh(client);
            throw error;
        }

        // Every broadcast leg (approval + swap) lands on the source chain.
        reportPendingSwap(client, account, {
            ...args,
            routeId: args.prepared.routeId,
            providerRouteId: args.prepared.providerRouteId,
            sourceAddress,
            hashes: result.hashes
        });

        await client.invalidateQueries(anyOfKeysParts(QueryKey.multichainWalletAssets));
        schedulePostBroadcastRefresh(client);
        return result;
    });
};
