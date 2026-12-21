import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { normalizeAnalyticsAssetId } from '@tonkeeper/core/dist/analytics/asset-id';
import { isEvmSwapNetwork } from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import {
    EvmGaslessCall,
    buildEvmTransferCall,
    relayerChainIdOfAsset
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessCall';
import {
    EvmGaslessError,
    EvmGaslessEstimate,
    EvmGaslessRelayer
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayer';
import {
    EvmGaslessRelayedChains,
    prebuildRelayedChainsOf
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayedChains';
import {
    PrebuildSwapRequest,
    prebuildNetworkOf
} from '@tonkeeper/core/dist/service/evm-gasless/relayedPrebuildSwap';
import { sendRelayedCalls } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessSendService';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';
import BigNumber from 'bignumber.js';
import type { ChainKitNetwork } from '@tonkeeper/core/dist/service/chainkit/chainKitClient';

import {
    toAnalyticsAmount,
    TransferInitiatedBy,
    useTrackTransactionSent
} from '../../../hooks/analytics/events-hooks';
import { useAppSdk } from '../../../hooks/appSdk';
import { useTranslation } from '../../../hooks/translation';
import { QueryKey, anyOfKeysParts } from '../../../libs/queryKey';
import { parseAssetIdHead } from '../../../pages/home/multichain/multichain-utils';
import { useBatteryApi, useBatteryBalance, useCanSeeBattery } from '../../battery';
import { getAccountSecret } from '../../mnemonic';
import { useActiveAccount, useActiveTonWalletConfig } from '../../wallet';
import { registerPendingActivity, schedulePostBroadcastRefresh } from '../transfer/pendingActivity';

export const useEvmGaslessRelayer = (): EvmGaslessRelayer => {
    const configuration = useBatteryApi();
    return useMemo(() => new EvmGaslessRelayer(configuration), [configuration]);
};

/** Whether an asset id lives on an EVM chain the relayer could carry. */
export const isEvmGaslessCandidate = (assetId: string): boolean =>
    isEvmSwapNetwork(parseAssetIdHead(assetId).network);

const useRelayedChain = (
    assetId: string | undefined,
    kind: 'evm' | 'prebuild'
): { relayed: boolean | undefined; feeAssetIds: string[] } => {
    const relayer = useEvmGaslessRelayer();
    const { basePath } = useBatteryApi();
    const cache = useMemo(
        () =>
            new EvmGaslessRelayedChains(
                () => relayer.config(),
                undefined,
                undefined,
                kind === 'prebuild' ? prebuildRelayedChainsOf : undefined
            ),
        [relayer, kind]
    );
    const chainId = assetId ? relayerChainIdOfAsset(assetId) : undefined;
    const enabled =
        !!assetId &&
        (kind === 'evm' ? isEvmGaslessCandidate(assetId) : !!prebuildNetworkOf(assetId));
    const { data, isLoading } = useQuery(
        [QueryKey.evmGaslessConfig, basePath, kind],
        () => cache.chains(),
        { enabled, staleTime: 60_000, retry: false }
    );
    if (!enabled) return { relayed: false, feeAssetIds: [] };
    if (isLoading) return { relayed: undefined, feeAssetIds: [] };
    const chain = data?.find(c => c.chainId === chainId);
    return { relayed: !!chain, feeAssetIds: chain?.assetIds ?? [] };
};

/**
 * Whether the relayer config lists the asset's chain. Availability comes from the relayer, not
 * from a flag: `relayed` is `undefined` while the config loads, `false` when it fails or omits
 * the chain.
 */
export const useEvmRelayedChain = (assetId: string | undefined) => useRelayedChain(assetId, 'evm');

/** The same for the TRON and Solana chains, whose swaps the relayer builds transactions for. */
export const usePrebuildRelayedChain = (assetId: string | undefined) =>
    useRelayedChain(assetId, 'prebuild');

/**
 * Battery can pay an EVM fee when the account can see it and its Settings switch for the kind of
 * operation is on: token transfers for Send, swaps for Swap.
 */
export const useEvmBatteryAllowed = (operation: 'send' | 'swap'): boolean => {
    const canSeeBattery = useCanSeeBattery();
    const { data: config } = useActiveTonWalletConfig();
    const switchOn =
        operation === 'send'
            ? config?.batterySettings.enabledForTokens
            : config?.batterySettings.enabledForSwaps;
    return !!canSeeBattery && !!switchOn;
};

/** The battery's charges: `undefined` while unknown, zero for a wallet without a battery. */
export const useBatteryCharges = (): bigint | undefined => {
    const { data, isLoading } = useBatteryBalance();
    if (isLoading) return undefined;
    return data ? BigInt(data.batteryUnitsBalance.integerValue().toFixed(0)) : 0n;
};

/**
 * A fee the emulation priced above the confirmed one comes back with the new price spelled in the
 * fee asset, for the user to confirm again; the quotes behind the screen are refreshed.
 */
export const useRepricedFeeError = () => {
    const client = useQueryClient();
    const { t } = useTranslation();
    return (
        error: unknown,
        fee: { kind: 'battery' | 'token'; symbol: string; decimals: number }
    ): unknown => {
        if (!(error instanceof EvmGaslessError) || error.kind !== 'repriced') return error;
        void client.invalidateQueries(anyOfKeysParts(QueryKey.estimate));
        const amount = new BigNumber((error.fee ?? 0n).toString()).shiftedBy(-fee.decimals);
        return new EvmGaslessError(
            'repriced',
            fee.kind === 'battery'
                ? t('send_fee_charges', { count: Number(error.fee ?? 0n) })
                : `${formatAmount(amount)} ${fee.symbol}`,
            error.code,
            false,
            error.fee
        );
    };
};

export const useEvmGaslessEstimates = ({
    calls,
    enabled
}: {
    calls: EvmGaslessCall[] | undefined;
    enabled: boolean;
}) => {
    const relayer = useEvmGaslessRelayer();
    return useQuery<EvmGaslessEstimate[], Error>(
        [
            QueryKey.estimate,
            'evm-gasless',
            calls?.map(c => [c.chainId, c.sender, c.to, c.value.toString(), c.data, c.kind].join())
        ],
        () => relayer.estimateBatch(calls!),
        { enabled: enabled && !!calls?.length, retry: false, keepPreviousData: true }
    );
};

export const usePrebuildGaslessEstimates = ({
    request,
    enabled
}: {
    request: PrebuildSwapRequest | undefined;
    enabled: boolean;
}) => {
    const relayer = useEvmGaslessRelayer();
    return useQuery<EvmGaslessEstimate[], Error>(
        [
            QueryKey.estimate,
            'prebuild-gasless',
            request?.chainId,
            request?.sender,
            request?.payloads.map(p => [p.id, p.type, JSON.stringify(p.meta)].join())
        ],
        () => relayer.estimatePayloads(request!.chainId, request!.sender, request!.payloads),
        { enabled: enabled && !!request, retry: false, keepPreviousData: true }
    );
};

export const useEvmTransferCall = (args: {
    sender: string | undefined;
    assetId: string;
    recipient: string;
    amount: bigint;
}): EvmGaslessCall | undefined =>
    useMemo(
        () =>
            args.sender
                ? buildEvmTransferCall({
                      sender: args.sender,
                      assetId: args.assetId,
                      recipient: args.recipient,
                      amount: args.amount
                  })
                : undefined,
        [args.sender, args.assetId, args.recipient, args.amount]
    );

export interface EvmGaslessSendInput {
    call: EvmGaslessCall;
    /** Relayer id of the fee asset. */
    feeAssetId: string;
    feeKind: 'battery' | 'token';
    /** The fee the user confirmed, in the fee asset's smallest unit. */
    confirmedFee: bigint;
    feeSymbol: string;
    feeDecimals: number;
    /** Wallet asset id of the sent asset, for the pending report and analytics. */
    assetId: string;
    /** Amount sent, in the sent asset's smallest unit. */
    amount: bigint;
    decimals: number;
    isCoin: boolean;
    isMax: boolean;
    initiatedBy?: TransferInitiatedBy;
}

export const useEvmGaslessSend = () => {
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const client = useQueryClient();
    const relayer = useEvmGaslessRelayer();
    const trackTransactionSent = useTrackTransactionSent();
    const repriced = useRepricedFeeError();

    return useMutation<{ hash?: string }, Error, EvmGaslessSendInput>(async input => {
        const secret = await getAccountSecret(sdk, account.id);
        if (secret.type !== 'mnemonic') {
            throw new Error('Multichain send requires a mnemonic account');
        }
        let result;
        try {
            result = await sendRelayedCalls({
                relayer,
                calls: [input.call],
                assetId: input.feeAssetId,
                feeKind: input.feeKind,
                confirmedFee: input.confirmedFee,
                network: parseAssetIdHead(input.assetId).network as ChainKitNetwork,
                mnemonic: secret.mnemonic
            });
        } catch (error) {
            throw repriced(error, {
                kind: input.feeKind,
                symbol: input.feeSymbol,
                decimals: input.feeDecimals
            });
        }

        trackTransactionSent({
            category: 'transfer',
            category_detail: input.isCoin ? 'coin' : 'token',
            asset: normalizeAnalyticsAssetId(input.assetId),
            amount: toAnalyticsAmount(input.amount, input.decimals),
            fee_asset: input.feeKind === 'battery' ? 'battery_charges' : 'gasless',
            is_max: input.isMax,
            initiated_by: input.initiatedBy
        });

        const { hash } = result;
        if (hash) {
            void registerPendingActivity({
                credentials: multichainApiWalletCredentials(account),
                assetId: input.assetId,
                txHash: hash,
                activityType: 'send'
            }).then(() => client.invalidateQueries(anyOfKeysParts(QueryKey.multichainActivity)));
        }

        await client.invalidateQueries(anyOfKeysParts(QueryKey.multichainWalletAssets));
        if (input.feeKind === 'battery') {
            await client.invalidateQueries(anyOfKeysParts(QueryKey.batteryBalance));
        }
        schedulePostBroadcastRefresh(client);
        return result;
    });
};
