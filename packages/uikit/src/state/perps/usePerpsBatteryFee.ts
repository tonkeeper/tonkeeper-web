import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Cell } from '@ton/core';

import { AssetAmount } from '@tonkeeper/core/dist/entries/crypto/asset/asset-amount';
import { TRON_USDT_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { TronAsset } from '@tonkeeper/core/dist/entries/crypto/asset/tron-asset';
import {
    TON_CONNECT_MSG_VARIANTS_ID,
    TonConnectTransactionPayload
} from '@tonkeeper/core/dist/entries/tonConnect';
import { isStandardTonWallet, isW5Version } from '@tonkeeper/core/dist/entries/wallet';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { TronNotEnoughBalanceEstimationError } from '@tonkeeper/core/dist/errors/TronNotEnoughBalanceEstimationError';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { EvmGaslessError } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayer';
import type { EvmFeeMethod } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import {
    PerpsBatteryRelayError,
    PerpsDepositBatteryRoute
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositFeeMethod';
import { multichainTonSignerOf } from '@tonkeeper/core/dist/service/sign/strategies/ton/multichain-ton-signer';
import { sentMessageHash } from '@tonkeeper/core/dist/service/ton-blockchain/sender/sent-message-hash';

import { useTonConnectTransactionService } from '../../hooks/blockchain/useBlockchainService';
import { TRON_SENDER_TYPE } from '../../hooks/blockchain/sender/useTronSender';
import {
    BATTERY_SENDER_CHOICE,
    useGetEstimationSender,
    useGetSender
} from '../../hooks/blockchain/useSender';
import { useToQueryKeyPart } from '../../hooks/useToQueryKeyPart';
import { QueryKey } from '../../libs/queryKey';
import { useBatteryAuthToken, useCanSeeBattery, useRequestBatteryAuthToken } from '../battery';
import { useBatteryCharges, useEvmBatteryAllowed } from '../multichain/evm-gasless/useEvmGasless';
import { useTronSenderFactory } from '../multichain/transfer/useMultichainTronUsdtTransfer';
import { useIsTronEnabledGlobally } from '../tron/tron';
import { useActiveAccount } from '../wallet';

type TonRoute = Extract<PerpsDepositBatteryRoute, { kind: 'ton' }>;

const tronUsdt = (units: bigint) =>
    new AssetAmount<TronAsset>({ asset: TRON_USDT_ASSET, weiAmount: units.toString() });

const tonPayload = (route: TonRoute, expiresAtMs: number): TonConnectTransactionPayload => ({
    valid_until: Math.floor(expiresAtMs / 1000),
    messages: route.messages,
    messagesVariants: { [TON_CONNECT_MSG_VARIANTS_ID.BATTERY]: { messages: route.messages } }
});

const chargesOf = (fee: { type: string; charges?: number }): bigint => {
    if (fee.type !== 'battery' || fee.charges === undefined) {
        throw new Error('The fee is not paid in Battery charges');
    }
    return BigInt(Math.ceil(fee.charges));
};

/**
 * What Battery would charge to pay the deposit. `short` is set when the
 * battery cannot cover it; `charges` is then the price when the sender could
 * name it, else zero.
 */
interface BatteryPrice {
    charges: bigint;
    short: boolean;
}

/**
 * Battery as a way to pay the network fee of a deposit from TON or TRON,
 * priced through the wallet's own senders. `method` is unset while Battery is
 * not offered or could not be priced; `pending` holds the form back while the
 * wallet authorises with the battery service or the price is on its way.
 */
export const usePerpsBatteryFee = ({
    route,
    quoteId,
    expiresAtMs,
    enabled,
    authoriseRequest
}: {
    route: PerpsDepositBatteryRoute | undefined;
    quoteId: string | undefined;
    expiresAtMs: number | undefined;
    enabled: boolean;
    /**
     * Counts the user's asks to authorise with the battery service. The wallet
     * unlock opens only after an ask, never while an amount is typed.
     */
    authoriseRequest: number;
}): {
    method: EvmFeeMethod | undefined;
    pending: boolean;
    needsAuth: boolean;
    refetch: () => void;
} => {
    const canSeeBattery = useCanSeeBattery();
    const tonAllowed = useEvmBatteryAllowed('swap');
    const tronRelayed = useIsTronEnabledGlobally();
    const { data: authToken } = useBatteryAuthToken();
    const authorise = useRequestBatteryAuthToken();
    const requestAuth = authorise.mutate;
    const batteryCharges = useBatteryCharges();
    const service = useTonConnectTransactionService();
    const getTonSender = useGetEstimationSender(BATTERY_SENDER_CHOICE);
    const makeTronSender = useTronSenderFactory(false);
    const senderKey = `${useToQueryKeyPart(getTonSender)}:${useToQueryKeyPart(makeTronSender)}`;

    const listed =
        enabled &&
        route !== undefined &&
        expiresAtMs !== undefined &&
        (route.kind === 'ton' ? tonAllowed : !!canSeeBattery && tronRelayed);

    const handledRequest = useRef(0);
    useEffect(() => {
        if (authoriseRequest === handledRequest.current) return;
        if (!listed) {
            // An ask made while Battery is not offered must not fire later, on another asset.
            handledRequest.current = authoriseRequest;
            return;
        }
        if (authToken !== null) return;
        handledRequest.current = authoriseRequest;
        requestAuth();
    }, [listed, authToken, authoriseRequest, requestAuth]);

    const price = useQuery<BatteryPrice, Error>(
        [QueryKey.estimate, 'perps-deposit-battery', route?.kind, quoteId, senderKey],
        async () => {
            if (route?.kind === 'ton') {
                if (!getTonSender) throw new Error('Battery is not ready');
                try {
                    const estimation = await service.estimate(
                        await getTonSender(),
                        tonPayload(route, expiresAtMs!)
                    );
                    return { charges: chargesOf(estimation.fee), short: false };
                } catch (e) {
                    if (e instanceof NotEnoughBatteryBalanceError) {
                        return { charges: 0n, short: true };
                    }
                    throw e;
                }
            }
            if (route?.kind === 'tron') {
                const sender = await makeTronSender(TRON_SENDER_TYPE.BATTERY);
                try {
                    const estimation = await sender.estimate(
                        route.recipient,
                        tronUsdt(route.amountUnits)
                    );
                    return { charges: chargesOf(estimation.fee), short: false };
                } catch (e) {
                    if (e instanceof TronNotEnoughBalanceEstimationError) {
                        return { charges: e.fee ? chargesOf(e.fee) : 0n, short: true };
                    }
                    throw e;
                }
            }
            throw new Error('The deposit has no Battery route');
        },
        { enabled: listed && !!authToken, retry: false, keepPreviousData: true }
    );

    const authorising =
        listed && (authToken === undefined || (authToken === null && authorise.isLoading));
    const pricing = listed && !!authToken && price.isLoading;
    const { refetch: refetchPrice } = price;
    const refetch = useCallback(() => void refetchPrice(), [refetchPrice]);

    const method = useMemo((): EvmFeeMethod | undefined => {
        if (!listed || authorising || pricing) return undefined;
        const base = { kind: 'battery', symbol: 'Battery', decimals: 0, available: true } as const;
        if (!authToken) {
            // Before the first ask Battery is listed unpriced; a declined
            // authorisation leaves it unpayable, with its top-up.
            return { ...base, fee: 0n, insufficient: !authorise.isIdle };
        }
        if (!price.data) return undefined;
        const { charges, short } = price.data;
        return {
            ...base,
            fee: charges,
            insufficient: short || (batteryCharges !== undefined && batteryCharges < charges)
        };
    }, [listed, authorising, pricing, authToken, authorise.isIdle, price.data, batteryCharges]);

    const needsAuth = listed && authToken === null && !authorise.isLoading;
    return { method, pending: authorising || pricing, needsAuth, refetch };
};

/**
 * Pays a deposit through Battery with the wallet's own senders and the seed
 * the payment has open, so no second password prompt shows. It prices the
 * payment again with the sender that signs and refuses a price above the one
 * the user confirmed. A failure says whether the payment may be out.
 */
export const usePerpsBatteryPayment = () => {
    const account = useActiveAccount();
    const service = useTonConnectTransactionService();
    const getEstimationSender = useGetEstimationSender(BATTERY_SENDER_CHOICE);
    const getSender = useGetSender();
    const makeTronSender = useTronSenderFactory(true);

    return useCallback(
        async (
            route: PerpsDepositBatteryRoute,
            confirmedCharges: bigint,
            expiresAtMs: number,
            mnemonic: string[]
        ): Promise<{ hash?: string }> => {
            const checkPrice = (charges: bigint) => {
                if (charges > confirmedCharges) {
                    throw new EvmGaslessError('repriced', '', undefined, false, charges);
                }
            };
            const refused = (e: unknown) =>
                e instanceof NotEnoughBatteryBalanceError || e instanceof UserCancelledError;

            if (route.kind === 'tron') {
                const amount = tronUsdt(route.amountUnits);
                try {
                    const sender = await makeTronSender(TRON_SENDER_TYPE.BATTERY, mnemonic);
                    const estimation = await sender.estimate(route.recipient, amount);
                    checkPrice(chargesOf(estimation.fee));
                    try {
                        return { hash: await sender.send(route.recipient, amount, estimation) };
                    } catch (e) {
                        throw new PerpsBatteryRelayError(e, !refused(e));
                    }
                } catch (e) {
                    throw e instanceof PerpsBatteryRelayError
                        ? e
                        : new PerpsBatteryRelayError(e, false);
                }
            }

            const payload = tonPayload(route, expiresAtMs);
            try {
                if (!getEstimationSender) throw new Error('Battery is not ready');
                const estimation = await service.estimate(await getEstimationSender(), payload);
                checkPrice(chargesOf(estimation.fee));
                const sender = await getSender(
                    BATTERY_SENDER_CHOICE,
                    multichainTonSignerOf(mnemonic)
                );
                try {
                    const boc = await service.send(sender, estimation, payload);
                    // Battery carries a W5 message inside the relayer's own, so the
                    // signed message never appears on chain under its hash.
                    const wallet = account.activeTonWallet;
                    const relayedInside =
                        isStandardTonWallet(wallet) && isW5Version(wallet.version);
                    return {
                        hash: relayedInside ? undefined : sentMessageHash(Cell.fromBase64(boc))
                    };
                } catch (e) {
                    throw new PerpsBatteryRelayError(e, !refused(e));
                }
            } catch (e) {
                throw e instanceof PerpsBatteryRelayError
                    ? e
                    : new PerpsBatteryRelayError(e, false);
            }
        },
        [account, service, getEstimationSender, getSender, makeTronSender]
    );
};
