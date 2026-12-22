import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cell } from '@ton/core';
import BigNumber from 'bignumber.js';

import type {
    CrossSwapAsset,
    CrossSwapPrepared,
    CrossSwapQuotedRoute
} from '@tonkeeper/core/dist/swapsApi';
import {
    TON_CONNECT_MSG_VARIANTS_ID,
    TonConnectTransactionPayload
} from '@tonkeeper/core/dist/entries/tonConnect';
import { TonEstimation } from '@tonkeeper/core/dist/entries/send';
import { isStandardTonWallet, isW5Version } from '@tonkeeper/core/dist/entries/wallet';
import { NotEnoughBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBalanceError';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { swapWalletAddress } from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import {
    isSplitTonSwapRoute,
    isTonJettonDepositRoute,
    tonSwapMessages
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapOperation';
import {
    checkSwapBeforeSigning,
    MultichainSwapExecutionInput
} from '@tonkeeper/core/dist/service/chainkit/multichainSwapExecution';
import { getMaxMessages } from '@tonkeeper/core/dist/service/tonConnect/connectService';

import { useTonConnectTransactionService } from '../../../hooks/blockchain/useBlockchainService';
import {
    BATTERY_SENDER_CHOICE,
    EXTERNAL_SENDER_CHOICE,
    useGetEstimationSender,
    useGetSender
} from '../../../hooks/blockchain/useSender';
import { useToQueryKeyPart } from '../../../hooks/useToQueryKeyPart';
import { useAnalyticsTrack } from '../../../hooks/analytics';
import { toAnalyticsFeeAsset } from '../../../hooks/analytics/events-hooks';
import { RedMetadata } from '../../../hooks/analytics/red-operation';
import { runSwapRedOperation, toSwapAnalyticsAssetId } from '../../../hooks/analytics/swap';
import { anyOfKeysParts, QueryKey } from '../../../libs/queryKey';
import { isNativeRow, parseAssetIdHead } from '../../../pages/home/multichain/multichain-utils';
import {
    useBatteryAuthToken,
    useBatteryBalance,
    useCanSeeBattery,
    useRequestBatteryAuthToken
} from '../../battery';
import { useActiveAccount, useActiveTonWalletConfig } from '../../wallet';
import { schedulePostBroadcastRefresh } from '../transfer/pendingActivity';
import {
    reportPendingSwap,
    useMultichainSwapAddresses,
    useSwapSourcePublicKey
} from './useMultichainSwap';
import { isBroadcastOutcomeUnknown } from '@tonkeeper/core/dist/utils/broadcastOutcome';
import { sentMessageHash } from '@tonkeeper/core/dist/service/ton-blockchain/sender/sent-message-hash';

/**
 * Fee methods of a relayed swap, in the native apps' order: the chain coin
 * through the wallet itself, or Battery through the relayer. There is no
 * gasless option for swaps on any platform.
 */
export type MultichainSwapFeeMethod = typeof EXTERNAL_SENDER_CHOICE | typeof BATTERY_SENDER_CHOICE;
export type MultichainSwapFeeMethodType = MultichainSwapFeeMethod['type'];

/**
 * Only a TON jetton swap can have Battery pay its fee. The native apps don't
 * offer Battery for a TON coin swap, and no other chain has a relayer.
 */
const isBatterySwapSource = (source: CrossSwapAsset): boolean =>
    parseAssetIdHead(source.assetId).network === 'ton' && !isNativeRow(source.assetId);

/**
 * Whether a swap is signed by the TON wallet sender rather than chain-kit. A
 * TON jetton swap is, so Battery can pay its fee — unless its route is a
 * jetton deposit descriptor, which is a jetton transfer rather than wallet
 * messages. A TON coin swap is only when its route is split over several
 * messages: chain-kit signs one message per transaction, and every part has
 * to go out in one. Until the route is prepared a jetton swap counts as
 * relayed and a coin swap does not.
 */
export const isRelayedSwap = (
    source: CrossSwapAsset,
    prepared: CrossSwapPrepared | undefined
): boolean => {
    if (parseAssetIdHead(source.assetId).network !== 'ton') return false;
    if (isNativeRow(source.assetId)) return !!prepared && isSplitTonSwapRoute(prepared);
    return !prepared || !isTonJettonDepositRoute(prepared);
};

/** The relayer and the wallet encoder both want base64 BOCs; some providers ship hex. */
const toBase64Boc = (value: string): string => {
    try {
        Cell.fromBase64(value);
        return value;
    } catch {
        return Cell.fromBoc(Buffer.from(value, 'hex'))[0].toBoc().toString('base64');
    }
};

/**
 * A prepared TON swap as the wallet-message payload the legacy senders sign,
 * once it has passed every check a swap passes before signing. The battery
 * variant carries the same messages: the relayer wraps them and charges the
 * fee off the wallet's battery balance.
 */
export const swapPayloadToTonConnect = async (
    swap: MultichainSwapExecutionInput,
    publicKeyHex?: string
): Promise<TonConnectTransactionPayload> => {
    const messages = tonSwapMessages(swap.prepared).map(message => ({
        address: message.address,
        amount: message.amount,
        payload: message.payload ? toBase64Boc(message.payload) : undefined
    }));
    await checkSwapBeforeSigning(swap, publicKeyHex);
    return {
        valid_until: Math.floor(new Date(swap.prepared.dateExpire).getTime() / 1000),
        messages,
        messagesVariants: { [TON_CONNECT_MSG_VARIANTS_ID.BATTERY]: { messages } }
    };
};

/**
 * Battery is listed for a swap it can pay whenever the wallet can use it and
 * has swap fees enabled for it, as on iOS — even with no charges or before
 * the wallet has authorised with the battery service, so the picker can lead
 * to a recharge.
 */
const useMultichainSwapFeeMethods = (
    enabled: boolean,
    batteryEligible: boolean
): { methods: MultichainSwapFeeMethod[] | undefined; isLoading: boolean } => {
    const canUseBattery = useCanSeeBattery();
    const { data: config } = useActiveTonWalletConfig();
    return useMemo(() => {
        if (!enabled) return { methods: undefined, isLoading: false };
        if (!batteryEligible) return { methods: [EXTERNAL_SENDER_CHOICE], isLoading: false };
        if (config === undefined) return { methods: undefined, isLoading: true };
        const battery = canUseBattery && config.batterySettings.enabledForSwaps;
        return {
            methods: battery
                ? [EXTERNAL_SENDER_CHOICE, BATTERY_SENDER_CHOICE]
                : [EXTERNAL_SENDER_CHOICE],
            isLoading: false
        };
    }, [enabled, batteryEligible, canUseBattery, config]);
};

export interface MultichainSwapFeeEstimate {
    method: MultichainSwapFeeMethod;
    estimation: TonEstimation | undefined;
    isLoading: boolean;
    isError: boolean;
    /** The paying balance can't cover this method: TON for the attached coins plus the fee, battery for the charges. */
    insufficient: boolean;
    refetch: () => void;
}

const useMultichainSwapFeeEstimates = ({
    payload,
    methods,
    tonBalance,
    batteryAuthPending,
    enabled,
    analyticsMetadata
}: {
    payload: TonConnectTransactionPayload | undefined;
    methods: MultichainSwapFeeMethod[] | undefined;
    /** Chain-coin balance of the TON wallet, in nanotons. */
    tonBalance: BigNumber | undefined;
    /** The wallet is still authorising with the battery service; its row is loading, not unpayable. */
    batteryAuthPending: boolean;
    enabled: boolean;
    analyticsMetadata: RedMetadata;
}): MultichainSwapFeeEstimate[] => {
    const track = useAnalyticsTrack();
    const service = useTonConnectTransactionService();
    const { data: batteryBalance } = useBatteryBalance();
    const { data: batteryAuthToken } = useBatteryAuthToken();
    const getExternalSender = useGetEstimationSender(EXTERNAL_SENDER_CHOICE);
    const getBatterySender = useGetEstimationSender(BATTERY_SENDER_CHOICE);
    // One stable key part per sender: the helper tracks identity, so a fresh
    // array literal here would re-key (and restart) the estimates every render.
    const externalSenderKey = useToQueryKeyPart(getExternalSender);
    const batterySenderKey = useToQueryKeyPart(getBatterySender);
    const senderKey = `${externalSenderKey}:${batterySenderKey}`;

    const senderOf = (method: MultichainSwapFeeMethod) =>
        method.type === 'external' ? getExternalSender : getBatterySender;
    // The battery estimate itself would request the auth proof; that is
    // driven explicitly by the relay hook instead, so a declined unlock
    // leaves an unpayable row rather than a failed estimate.
    const canPrice = (method: MultichainSwapFeeMethod) =>
        method.type === 'external' || !!batteryAuthToken;

    const queries = useQueries({
        queries: (methods ?? []).map(method => ({
            queryKey: [QueryKey.estimate, 'multichain-swap-relay', method.type, payload, senderKey],
            queryFn: ({ signal }: { signal?: AbortSignal }): Promise<TonEstimation> =>
                runSwapRedOperation(
                    track,
                    {
                        operation: 'emulate',
                        errorType: 'fee_calculation_failed',
                        signal,
                        metadata: {
                            ...analyticsMetadata,
                            fee_paid_in: toAnalyticsFeeAsset(method.type)
                        }
                    },
                    async () => {
                        const getSender = senderOf(method);
                        if (!getSender) throw new Error('Fee method is not ready');
                        return service.estimate(await getSender(), payload!);
                    }
                ),
            enabled: enabled && !!payload && !!senderOf(method) && canPrice(method),
            retry: false,
            keepPreviousData: true
        }))
    });

    const attached = payload
        ? payload.messages.reduce((acc, m) => acc.plus(m.amount), new BigNumber(0))
        : new BigNumber(0);

    return (methods ?? []).map((method, i) => {
        const q = queries[i];
        const estimation = q?.data;
        // The legacy service refuses to price a transfer the paying balance
        // can't cover; that is a disabled row, not a broken estimate.
        const shortBalance =
            q?.error instanceof NotEnoughBalanceError ||
            q?.error instanceof NotEnoughBatteryBalanceError;
        let insufficient = shortBalance || !canPrice(method);
        if (estimation) {
            if (method.type === 'external') {
                const fee =
                    estimation.fee.type === 'ton-asset' ? estimation.fee.extra.weiAmount : 0;
                insufficient = !!tonBalance && tonBalance.lt(attached.plus(fee));
            } else {
                insufficient =
                    estimation.fee.type === 'battery' &&
                    !!batteryBalance &&
                    batteryBalance.batteryUnitsBalance.lt(estimation.fee.charges);
            }
        }
        return {
            method,
            estimation,
            isLoading:
                (!!q && q.isLoading && q.fetchStatus !== 'idle' && canPrice(method)) ||
                (method.type === 'battery' && batteryAuthPending),
            isError: !!q?.isError && !shortBalance,
            insufficient,
            refetch: () => void q?.refetch()
        };
    });
};

/**
 * Default method, as on iOS: Battery when it has the charges, else the chain
 * coin when the wallet can afford it, else whatever is affordable. When
 * nothing can pay it is Battery again, whose shortfall a top-up fixes.
 */
export const pickDefaultSwapFeeMethod = (
    estimates: MultichainSwapFeeEstimate[]
): MultichainSwapFeeMethodType | undefined => {
    if (estimates.length === 0) return undefined;
    const battery = estimates.find(e => e.method.type === 'battery');
    if (battery?.estimation && !battery.insufficient) return 'battery';
    const coin = estimates.find(e => e.method.type === 'external');
    if (coin?.estimation && !coin.insufficient) return 'external';
    const affordable = estimates.find(e => e.estimation && !e.insufficient);
    return (affordable ?? battery ?? estimates[0]).method.type;
};

export interface MultichainSwapRelaySendInput {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
    /** Swap-backend id of the prepared route `payload` was built from. */
    routeId: string;
    /** The aggregator's id of the prepared route, when the prepare minted one. */
    providerRouteId: string | undefined;
    route: CrossSwapQuotedRoute | undefined;
    payload: TonConnectTransactionPayload;
    method: MultichainSwapFeeMethod;
    estimation: TonEstimation;
}

const useMultichainSwapRelaySend = () => {
    const account = useActiveAccount();
    const client = useQueryClient();
    const getSender = useGetSender();
    const service = useTonConnectTransactionService();

    return useMutation<{ hashes: string[] }, Error, MultichainSwapRelaySendInput>(async input => {
        let boc;
        try {
            boc = await service.send(
                await getSender(input.method),
                input.estimation,
                input.payload
            );
        } catch (error) {
            if (isBroadcastOutcomeUnknown(error)) schedulePostBroadcastRefresh(client);
            throw error;
        }
        const external = Cell.fromBase64(boc);
        const hash = sentMessageHash(external);

        // Battery carries a W5 swap on chain inside the relayer's own message. Where the relayer
        // did not name that message, the hash known here is of the one signed by the wallet, which
        // never appears on chain: a pending record under it would never settle.
        const wallet = account.activeTonWallet;
        const relayedInside =
            input.method.type === 'battery' &&
            isStandardTonWallet(wallet) &&
            isW5Version(wallet.version) &&
            hash === external.hash().toString('hex');
        if (!relayedInside) {
            reportPendingSwap(client, account, {
                sourceAsset: input.sourceAsset,
                destinationAsset: input.destinationAsset,
                sourceAddress: account.activeTonWallet.rawAddress,
                routeId: input.routeId,
                providerRouteId: input.providerRouteId,
                route: input.route,
                hashes: [hash]
            });
        }

        await client.invalidateQueries(anyOfKeysParts(QueryKey.multichainWalletAssets));
        if (input.method.type === 'battery') {
            await client.invalidateQueries(anyOfKeysParts(QueryKey.batteryBalance));
        }
        schedulePostBroadcastRefresh(client);
        return { hashes: [hash] };
    });
};

/**
 * Everything the confirm screen needs to price and pay a relayed swap: the
 * priced fee methods, the picked one, and the send. Inactive (all fields
 * empty, no requests) for swaps that are not relayable.
 */
export const useMultichainSwapTonRelay = ({
    source,
    destination,
    route,
    prepared,
    unlimitedApproval,
    spendLimit,
    tonBalance,
    authoriseBattery,
    selectedType,
    setSelectedType,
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
    /** Chain-coin balance of the TON wallet, in nanotons. */
    tonBalance: BigNumber | undefined;
    /** The user is looking at the fee methods: only then may the wallet be asked to sign the battery proof. */
    authoriseBattery: boolean;
    /**
     * The picked fee method. The caller owns it because the route is prepared
     * for it: a Battery-paid swap sends its unspent gas back to the battery.
     */
    selectedType: MultichainSwapFeeMethodType | undefined;
    setSelectedType: (type: MultichainSwapFeeMethodType | undefined) => void;
    /** The route could not be prepared, so there is nothing to price. */
    prepareFailed: boolean;
    enabled: boolean;
}) => {
    const account = useActiveAccount();
    const addresses = useMultichainSwapAddresses();
    const publicKeyHex = useSwapSourcePublicKey(source);
    const relayed = !!source && isRelayedSwap(source, prepared);
    const active = relayed && enabled;

    // A prepare that can't be signed as confirmed — expired, malformed, off
    // the confirmed route, or refused by chain-kit — fails the confirm, whose
    // retry refreshes the quote behind it.
    const built = useQuery<TonConnectTransactionPayload, Error>(
        [
            QueryKey.estimate,
            'multichain-swap-relay-payload',
            prepared?.routeId,
            prepared?.operation.payloads.map(p => p.id).join(','),
            route?.routeId,
            unlimitedApproval,
            spendLimit?.toString(),
            publicKeyHex,
            selectedType === 'battery'
        ],
        () =>
            swapPayloadToTonConnect(
                {
                    sourceAsset: source!,
                    destinationAsset: destination!,
                    sourceAddress: swapWalletAddress(source!.chainId, addresses!),
                    destinationAddress: swapWalletAddress(destination!.chainId, addresses!),
                    prepared: prepared!,
                    route: route!,
                    unlimitedApproval,
                    spendLimit: spendLimit!
                },
                publicKeyHex
            ),
        {
            enabled:
                active &&
                !!source &&
                !!destination &&
                !!route &&
                !!prepared &&
                !!addresses &&
                spendLimit !== undefined,
            retry: false
        }
    );
    const payload = active ? built.data : undefined;
    const invalid = active && built.isError;
    // The wallet contract refuses a transaction with more messages than its
    // version takes, so such a route fails here rather than on-chain.
    const overMessageCap = !!payload && payload.messages.length > getMaxMessages(account);

    const { methods, isLoading: methodsLoading } = useMultichainSwapFeeMethods(
        active,
        !!source && isBatterySwapSource(source)
    );

    // iOS authorises with the battery service silently; on web the proof is
    // signed by the TON wallet, which asks to unlock it. That is requested
    // once the user opens the fee methods, never while an amount is typed,
    // when Battery is on the list and the wallet has not authorised yet.
    // Declining leaves Battery unpayable with Recharge.
    const { data: batteryAuthToken } = useBatteryAuthToken();
    const batteryAuth = useRequestBatteryAuthToken();
    const requestBatteryAuth = batteryAuth.mutate;
    const batteryListed = !!methods?.some(m => m.type === 'battery');
    useEffect(() => {
        if (active && authoriseBattery && batteryListed && batteryAuthToken === null) {
            requestBatteryAuth();
        }
    }, [active, authoriseBattery, batteryListed, batteryAuthToken, requestBatteryAuth]);

    const estimates = useMultichainSwapFeeEstimates({
        payload,
        methods,
        tonBalance,
        batteryAuthPending: batteryListed && batteryAuthToken === null && batteryAuth.isLoading,
        enabled: active && !overMessageCap,
        analyticsMetadata: {
            from_asset: source && toSwapAnalyticsAssetId(source.assetId),
            to_asset: destination && toSwapAnalyticsAssetId(destination.assetId),
            provider: route?.aggregator
        }
    });

    // A method that fails to price leaves the picker, as on iOS. Only when
    // every method failed is the failure shown on the row, with a retry.
    const usable =
        overMessageCap || invalid
            ? []
            : estimates.filter(e => !e.isError && (e.estimation || e.insufficient));
    const pending =
        active &&
        !prepareFailed &&
        !overMessageCap &&
        !invalid &&
        (methodsLoading || !payload || estimates.some(e => e.isLoading));
    const allFailed =
        active &&
        !prepareFailed &&
        !pending &&
        (overMessageCap || invalid || (estimates.length > 0 && usable.length === 0));

    // The default is chosen once every method is priced, so the row doesn't
    // hop between methods as estimates land. A manual pick outlives the
    // amount it was made for, and returns whenever it can pay.
    const [preferredType, setPreferredType] = useState<MultichainSwapFeeMethodType>();
    const usableSignature = usable.map(e => `${e.method.type}:${e.insufficient}`).join('|');
    useEffect(() => {
        if (!active || pending || prepareFailed) return;
        if (selectedType && usable.some(e => e.method.type === selectedType)) return;
        const preferred = usable.find(
            e => e.method.type === preferredType && e.estimation && !e.insufficient
        );
        setSelectedType(preferred?.method.type ?? pickDefaultSwapFeeMethod(usable));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, pending, prepareFailed, usableSignature, selectedType]);
    useEffect(() => {
        if (!active) setSelectedType(undefined);
    }, [active, setSelectedType]);

    const selected = pending ? undefined : usable.find(e => e.method.type === selectedType);
    const send = useMultichainSwapRelaySend();

    return {
        relayed,
        payload,
        /** Why the swap could not be built into wallet messages, when it could not. */
        payloadError: active ? built.error ?? undefined : undefined,
        estimates,
        usable,
        selected,
        selectedType,
        setSelectedType: (type: MultichainSwapFeeMethodType) => {
            setPreferredType(type);
            setSelectedType(type);
        },
        pending,
        allFailed,
        // As on iOS the picker also opens for a lone method that can't pay,
        // since that is where the recharge / add-funds actions live.
        canPick: usable.length > 1 || !!selected?.insufficient,
        refetchAll: () => estimates.forEach(e => e.refetch()),
        send
    };
};
