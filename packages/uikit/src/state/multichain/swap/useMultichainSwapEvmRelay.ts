import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
    CrossSwapAsset,
    CrossSwapPrepare,
    CrossSwapRoute
} from '@tonkeeper/core/dist/swapsApi';
import {
    MultichainSwapEstimation,
    swapAssetWalletId,
    swapWalletAddress
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import type { ChainKitNetwork } from '@tonkeeper/core/dist/service/chainkit/chainKitClient';
import {
    EvmFeeKey,
    EvmFeeMethod,
    buildTokenAndBatteryMethods,
    evmFeeKey
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import {
    EvmSwapCalls,
    evmSwapCalls
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessSwap';
import { sendRelayedCalls } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessSendService';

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
    useRepricedFeeError
} from '../evm-gasless/useEvmGasless';
import { useMultichainWalletAssets } from '../useMultichainWalletAssets';
import { schedulePostBroadcastRefresh } from '../transfer/pendingActivity';
import { reportPendingSwap, useMultichainSwapAddresses } from './useMultichainSwap';

const toBigInt = (value: string) => BigInt(value.split('.')[0] || '0');

export interface EvmSwapSendInput {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
    routeId: string;
    providerRouteId?: string;
    route: CrossSwapRoute;
    calls: EvmSwapCalls['calls'];
    method: EvmFeeMethod;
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
            ({ hash } = await sendRelayedCalls({
                relayer,
                calls: input.calls,
                assetId: method.relayerAssetId,
                feeKind: method.kind === 'battery' ? 'battery' : 'token',
                confirmedFee: method.fee,
                network: parseAssetIdHead(input.sourceAsset.assetId).network as ChainKitNetwork,
                mnemonic: secret.mnemonic
            }));
        } catch (error) {
            throw repriced(error, { symbol: method.symbol, decimals: method.decimals });
        }
        const hashes = hash ? [hash] : [];
        if (hash) {
            reportPendingSwap(client, account, {
                sourceAsset: input.sourceAsset,
                destinationAsset: input.destinationAsset,
                sourceAddress: input.calls[0].sender,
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
    coin,
    coinBalance,
    coinSpend,
    sourceUnits,
    enabled
}: {
    source: CrossSwapAsset | undefined;
    destination: CrossSwapAsset | undefined;
    route: CrossSwapRoute | undefined;
    prepared: CrossSwapPrepare | undefined;
    unlimitedApproval: boolean;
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
    enabled: boolean;
}) => {
    const addresses = useMultichainSwapAddresses();
    const sourceWalletId = source ? swapAssetWalletId(source.assetId) : undefined;
    const candidate = !!sourceWalletId && isEvmGaslessCandidate(sourceWalletId);
    const { relayed: chainRelayed } = useEvmRelayedChain(sourceWalletId);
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
    const callsQuery = useQuery<EvmSwapCalls | null, Error>(
        [
            QueryKey.estimate,
            'evm-swap-calls',
            prepared?.routeId,
            prepared?.payloads.map(p => p.payloadId).join(','),
            unlimitedApproval,
            sender,
            destination?.assetId
        ],
        async () =>
            (await evmSwapCalls(
                {
                    sourceAsset: source!,
                    destinationAsset: destination!,
                    destinationAddress: swapWalletAddress(destination!.chainId, addresses!),
                    prepared: prepared!,
                    route: route!,
                    unlimitedApproval
                },
                sender!
            )) ?? null,
        {
            enabled:
                active &&
                chainRelayed === true &&
                !!source &&
                !!destination &&
                !!route &&
                !!prepared &&
                !!addresses &&
                !!sender,
            retry: false
        }
    );
    const calls = callsQuery.data ?? undefined;
    const gasless = useEvmGaslessEstimates({ calls: calls?.calls, enabled: active && !!calls });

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
                      estimates: (gasless.data ?? []).filter(e => batteryAllowed || !e.isBattery),
                      held,
                      sentAssetId: swapAssetWalletId(source.assetId),
                      sentAmount: sourceUnits ?? 0n,
                      batteryCharges
                  })
                : [],
        [gasless.data, batteryAllowed, held, source, sourceUnits, batteryCharges]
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
        chainRelayed === undefined || callsQuery.isLoading || (!!calls && gasless.isLoading);
    const pending = active && (relayedPricing || coin.isLoading);
    const usable = active ? methods : [];
    const allFailed = active && !pending && usable.length === 0 && coin.isError;

    const [selectedKey, setSelectedKey] = useState<EvmFeeKey>();
    const signature = usable.map(m => `${evmFeeKey(m)}:${m.insufficient}`).join('|');
    useEffect(() => {
        if (!active) {
            setSelectedKey(undefined);
            return;
        }
        if (pending) return;
        if (selectedKey && usable.some(m => evmFeeKey(m) === selectedKey)) return;
        const first = usable.find(m => !m.insufficient && m.available) ?? usable[0];
        setSelectedKey(first && evmFeeKey(first));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, pending, signature, selectedKey]);

    const selected = pending ? undefined : usable.find(m => evmFeeKey(m) === selectedKey);
    const send = useEvmSwapSend();

    return {
        relayed,
        calls: calls?.calls,
        usable,
        selected,
        selectedKey,
        setSelectedKey,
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
