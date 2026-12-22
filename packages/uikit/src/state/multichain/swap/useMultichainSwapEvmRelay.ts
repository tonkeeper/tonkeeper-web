import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
    CrossSwapAsset,
    CrossSwapPrepared,
    CrossSwapQuotedRoute
} from '@tonkeeper/core/dist/swapsApi';
import {
    swapAssetWalletId,
    swapWalletAddress
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import type { MultichainSwapEstimation } from '@tonkeeper/core/dist/service/chainkit/multichainSwapExecution';
import type { ChainKitNetwork } from '@tonkeeper/core/dist/service/chainkit/chainKitClient';
import {
    EvmFeeKey,
    EvmFeeMethod,
    buildTokenAndBatteryMethods,
    canPay,
    evmFeeKey
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import {
    EvmSwapCalls,
    evmSwapCalls
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessSwap';
import { sendRelayedCalls } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessSendService';
import {
    PrebuildSwapRequest,
    prebuildNetworkOf,
    prebuildSwapRequest,
    sendPrebuildSwap
} from '@tonkeeper/core/dist/service/evm-gasless/relayedPrebuildSwap';

import { QueryKey, anyOfKeysParts } from '../../../libs/queryKey';
import { parseAssetIdHead } from '../../../pages/home/multichain/multichain-utils';
import { useAppSdk } from '../../../hooks/appSdk';
import { useActiveAccount } from '../../wallet';
import { getAccountSecret } from '../../mnemonic';
import {
    isEvmGaslessCandidate,
    useBatteryCharges,
    useEvmBatteryAllowed,
    useEvmGaslessEstimates,
    useEvmGaslessRelayer,
    useEvmRelayedChain,
    usePrebuildGaslessEstimates,
    usePrebuildRelayedChain,
    useRepricedFeeError
} from '../evm-gasless/useEvmGasless';
import { useMultichainWalletAssets } from '../useMultichainWalletAssets';
import { schedulePostBroadcastRefresh } from '../transfer/pendingActivity';
import { reportPendingSwap, useMultichainSwapAddresses } from './useMultichainSwap';

const toBigInt = (value: string) => BigInt(value.split('.')[0] || '0');

/** A swap the relayer carries: EVM calls it batches, or the route's payloads on TRON and Solana. */
export type RelayedSwapRequest =
    | { kind: 'evm'; calls: EvmSwapCalls['calls'] }
    | { kind: 'prebuild'; request: PrebuildSwapRequest };

const senderOf = (request: RelayedSwapRequest): string =>
    request.kind === 'evm' ? request.calls[0].sender : request.request.sender;

export interface EvmSwapSendInput {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
    routeId: string;
    providerRouteId?: string;
    route: CrossSwapQuotedRoute;
    request: RelayedSwapRequest;
    method: EvmFeeMethod;
    /** The fee of the coin method priced for the same swap, when it is known. */
    coinFee?: bigint;
}

export const useEvmSwapSend = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const client = useQueryClient();
    const relayer = useEvmGaslessRelayer();
    const repriced = useRepricedFeeError();

    return useMutation<{ hashes: string[] }, Error, EvmSwapSendInput>(async input => {
        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('Multichain swap requires a mnemonic account');
        }
        const { method } = input;
        if (!method.relayerAssetId) throw new Error('The fee method is not a relayed one');
        let hash: string | undefined;
        try {
            if (input.request.kind === 'prebuild' && method.kind !== 'battery') {
                throw new Error('Only Battery pays the fee of a TRON or Solana swap');
            }
            ({ hash } =
                input.request.kind === 'evm'
                    ? await sendRelayedCalls({
                          relayer,
                          calls: input.request.calls,
                          assetId: method.relayerAssetId,
                          feeKind: method.kind === 'battery' ? 'battery' : 'token',
                          confirmedFee: method.fee,
                          network: parseAssetIdHead(input.sourceAsset.assetId)
                              .network as ChainKitNetwork,
                          mnemonic: secret.mnemonic
                      })
                    : await sendPrebuildSwap({
                          relayer,
                          request: input.request.request,
                          assetId: method.relayerAssetId,
                          feeKind: 'battery',
                          confirmedFee: method.fee,
                          coinFee: input.coinFee,
                          mnemonic: secret.mnemonic
                      }));
        } catch (error) {
            throw repriced(error, {
                kind: method.kind === 'battery' ? 'battery' : 'token',
                symbol: method.symbol,
                decimals: method.decimals
            });
        }
        const hashes = hash ? [hash] : [];
        if (hash) {
            reportPendingSwap(client, account, {
                sourceAsset: input.sourceAsset,
                destinationAsset: input.destinationAsset,
                sourceAddress: senderOf(input.request),
                routeId: input.routeId,
                providerRouteId: input.providerRouteId,
                route: input.route,
                hashes
            });
        }
        await client.invalidateQueries(anyOfKeysParts(QueryKey.multichainWalletAssets));
        if (method.kind === 'battery') {
            await client.invalidateQueries(anyOfKeysParts(QueryKey.batteryBalance));
        }
        schedulePostBroadcastRefresh(client);
        return { hashes };
    });
};

/**
 * The fee methods of an EVM swap on a chain the relayer carries: Battery, the chain coin and the
 * relayer's fee tokens, priced side by side. Inactive (no requests) off such chains.
 */
export const useMultichainSwapEvmRelay = ({
    source,
    destination,
    route,
    prepared,
    unlimitedApproval,
    spendLimit,
    coin,
    coinBalance,
    coinSpend,
    sourceUnits,
    prepareFailed,
    enabled
}: {
    source: CrossSwapAsset | undefined;
    destination: CrossSwapAsset | undefined;
    route: CrossSwapQuotedRoute | undefined;
    prepared: CrossSwapPrepared | undefined;
    unlimitedApproval: boolean;
    /** The most of the source asset, in base units, the user agreed to pay. */
    spendLimit: bigint | undefined;
    /** The chain-kit estimate that prices the coin method. */
    coin: {
        data: MultichainSwapEstimation | undefined;
        isLoading: boolean;
        isError: boolean;
        refetch: () => void;
    };
    /** The chain coin the wallet holds, in its smallest unit. */
    coinBalance: bigint;
    /** The coin the swap attaches to its payload, in its smallest unit. */
    coinSpend: bigint | undefined;
    /** The swapped amount, in the source asset's smallest unit. */
    sourceUnits: bigint | undefined;
    /** The route could not be prepared, so there is nothing to price. */
    prepareFailed: boolean;
    enabled: boolean;
}) => {
    const addresses = useMultichainSwapAddresses();
    const sourceWalletId = source ? swapAssetWalletId(source.assetId) : undefined;
    const isPrebuild = !!sourceWalletId && !!prebuildNetworkOf(sourceWalletId);
    const candidate = !!sourceWalletId && (isPrebuild || isEvmGaslessCandidate(sourceWalletId));
    const evmChain = useEvmRelayedChain(sourceWalletId);
    const prebuildChain = usePrebuildRelayedChain(sourceWalletId);
    const { relayed: chainRelayed } = isPrebuild ? prebuildChain : evmChain;
    const relayed = candidate && chainRelayed !== false;
    const active = relayed && enabled;
    const batteryAllowed = useEvmBatteryAllowed('swap');
    const batteryCharges = useBatteryCharges();
    const { data: assetsData } = useMultichainWalletAssets();

    const sender = useMemo(() => {
        if (!source || !addresses) return undefined;
        try {
            return swapWalletAddress(source.chainId, addresses);
        } catch {
            return undefined;
        }
    }, [source, addresses]);

    // A route the relayer cannot carry, or one that fails validation, leaves the coin as the only method.
    const requestQuery = useQuery<RelayedSwapRequest | null, Error>(
        [
            QueryKey.estimate,
            'relayed-swap-request',
            prepared?.routeId,
            prepared?.operation.payloads.map(p => p.id).join(','),
            unlimitedApproval,
            spendLimit?.toString(),
            sender,
            destination?.assetId
        ],
        async () => {
            const input = {
                sourceAsset: source!,
                destinationAsset: destination!,
                sourceAddress: sender!,
                destinationAddress: swapWalletAddress(destination!.chainId, addresses!),
                prepared: prepared!,
                route: route!,
                unlimitedApproval,
                spendLimit: spendLimit!
            };
            if (isPrebuild) {
                const request = await prebuildSwapRequest(input);
                return request ? { kind: 'prebuild', request } : null;
            }
            const calls = await evmSwapCalls(input);
            return calls ? { kind: 'evm', calls: calls.calls } : null;
        },
        {
            enabled:
                active &&
                chainRelayed === true &&
                !!source &&
                !!destination &&
                !!route &&
                !!prepared &&
                !!addresses &&
                !!sender &&
                spendLimit !== undefined,
            retry: false
        }
    );
    const request = requestQuery.data ?? undefined;
    const evmEstimates = useEvmGaslessEstimates({
        calls: request?.kind === 'evm' ? request.calls : undefined,
        enabled: active && request?.kind === 'evm'
    });
    const prebuildEstimates = usePrebuildGaslessEstimates({
        request: request?.kind === 'prebuild' ? request.request : undefined,
        enabled: active && request?.kind === 'prebuild'
    });
    const gasless = isPrebuild ? prebuildEstimates : evmEstimates;

    const held = useMemo(
        () =>
            (assetsData?.assets ?? []).map(a => ({
                assetId: a.assetId,
                balance: toBigInt(a.balance),
                symbol: a.symbol,
                decimals: a.decimals,
                asset: a
            })),
        [assetsData]
    );

    const coinMethod = useMemo<EvmFeeMethod | undefined>(() => {
        const data = coin.data;
        if (!data) return undefined;
        return {
            kind: 'coin',
            symbol: data.feeSymbol,
            decimals: data.feeDecimals,
            fee: data.feeAmount,
            available: true,
            insufficient:
                data.reserveInsufficient || data.feeAmount + (coinSpend ?? 0n) > coinBalance
        };
    }, [coin.data, coinBalance, coinSpend]);

    const relayedMethods = useMemo(
        () =>
            source
                ? buildTokenAndBatteryMethods({
                      estimates: (gasless.data ?? []).filter(e =>
                          e.isBattery ? batteryAllowed : !isPrebuild
                      ),
                      held,
                      sentAssetId: swapAssetWalletId(source.assetId),
                      sentAmount: sourceUnits ?? 0n,
                      batteryCharges
                  })
                : [],
        [gasless.data, batteryAllowed, isPrebuild, held, source, sourceUnits, batteryCharges]
    );
    const methods = useMemo(
        () => [
            ...relayedMethods.filter(m => m.kind === 'battery'),
            ...(coinMethod ? [coinMethod] : []),
            ...relayedMethods.filter(m => m.kind === 'token')
        ],
        [relayedMethods, coinMethod]
    );

    const relayedPricing =
        chainRelayed === undefined || requestQuery.isLoading || (!!request && gasless.isLoading);
    const pending = active && !prepareFailed && (relayedPricing || coin.isLoading);
    const usable = active ? methods : [];
    const allFailed = active && !pending && usable.length === 0 && coin.isError;

    const [selectedKey, setSelectedKey] = useState<EvmFeeKey>();
    // A manual pick outlives the amount it was made for, and returns whenever it can pay.
    const [preferredKey, setPreferredKey] = useState<EvmFeeKey>();
    const signature = usable.map(m => `${evmFeeKey(m)}:${m.insufficient}`).join('|');
    useEffect(() => {
        if (!active) {
            setSelectedKey(undefined);
            return;
        }
        if (pending || prepareFailed) return;
        if (selectedKey && usable.some(m => evmFeeKey(m) === selectedKey)) return;
        const payable = usable.filter(canPay);
        const first = payable.find(m => evmFeeKey(m) === preferredKey) ?? payable[0] ?? usable[0];
        setSelectedKey(first && evmFeeKey(first));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, pending, prepareFailed, signature, selectedKey]);

    const selected = pending ? undefined : usable.find(m => evmFeeKey(m) === selectedKey);
    const send = useEvmSwapSend();

    return {
        relayed,
        request,
        /** Why the swap could not be built into a relayed request, when it failed a check. */
        callsError: active ? requestQuery.error ?? undefined : undefined,
        usable,
        selected,
        selectedKey,
        setSelectedKey: (key: EvmFeeKey) => {
            setPreferredKey(key);
            setSelectedKey(key);
        },
        pending,
        allFailed,
        canPick: usable.length > 1 || !!selected?.insufficient,
        refetchAll: () => {
            coin.refetch();
            void gasless.refetch();
        },
        refetchFailed: () => {
            if (coin.isError) coin.refetch();
            if (gasless.isError) void gasless.refetch();
        },
        send
    };
};
