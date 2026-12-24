import { FC, useMemo } from 'react';
import BigNumber from 'bignumber.js';

import {
    EvmFeeKey,
    EvmFeeMethod,
    evmFeeKey as keyOf,
    buildTokenAndBatteryMethods,
    maxSendAmount
} from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import { buildEvmTransferCall } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessCall';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { rampSourceToInitiatedBy } from '../../../hooks/analytics/send';
import {
    useBatteryCharges,
    useEvmBatteryAllowed,
    useEvmGaslessEstimates,
    useEvmGaslessSend,
    useEvmRelayedChain,
    useEvmTransferCall
} from '../../../state/multichain/evm-gasless/useEvmGasless';
import {
    useMultichainEstimateTransfer,
    useMultichainSendTransfer
} from '../../../state/multichain/transfer/useMultichainTransfer';
import { useChainKitTransferInput } from '../../../state/multichain/transfer/useChainKitTransferInput';
import { useActiveWalletForChain } from '../../../state/wallet';
import { parseAssetIdHead } from '../../../pages/home/multichain/multichain-utils';
import {
    FeeMethodEstimate,
    RelayedSendConfirm,
    emptyCoinShortfall,
    isSendStarted,
    SendConfirmScreenProps,
    ShellSend,
    Shortfall
} from './SendConfirmShell';
import { useEvmFeeMethodView } from './useEvmFeeMethodView';

const toBigInt = (value: string) => BigInt(new BigNumber(value).integerValue().toFixed(0));

/**
 * Confirm step of an EVM send on a chain the relayer carries: Battery, the chain coin and the
 * relayer's fee tokens priced side by side. The coin goes through chain-kit as ever; Battery and
 * a token go through the relayer, which broadcasts the transfer.
 */
export const EvmGaslessSendConfirmScreen: FC<SendConfirmScreenProps> = props => {
    const { isOpen, state } = props;
    const { asset } = state;
    const fromWallet = useActiveWalletForChain(asset.chain);
    const { network, type } = parseAssetIdHead(asset.assetId);
    const isCoin = type === 'coin';
    const view = useEvmFeeMethodView(network);
    const { nativeAsset, held: heldAssets } = view;
    const balance = toBigInt(asset.balance);

    const coinSend = useMultichainSendTransfer();
    const gaslessSend = useEvmGaslessSend();
    const send: ShellSend = {
        isLoading: coinSend.isLoading || gaslessSend.isLoading,
        isSuccess: coinSend.isSuccess || gaslessSend.isSuccess,
        isError: coinSend.isError || gaslessSend.isError,
        error: gaslessSend.error ?? coinSend.error,
        reset: () => {
            coinSend.reset();
            gaslessSend.reset();
        },
        checking: coinSend.checking,
        stopChecking: coinSend.stopChecking
    };

    const sendStarted = isSendStarted(send);

    const input = useChainKitTransferInput(asset, state);
    const coinEstimate = useMultichainEstimateTransfer({
        input,
        enabled: isOpen && !!input && !sendStarted
    });

    const { relayed } = useEvmRelayedChain(asset.assetId);
    const batteryAllowed = useEvmBatteryAllowed('send');
    const batteryCharges = useBatteryCharges();
    const call = useEvmTransferCall({
        sender: fromWallet?.rawAddress,
        assetId: asset.assetId,
        recipient: state.toAddress,
        amount: state.amount
    });
    const gasless = useEvmGaslessEstimates({
        calls: call ? [call] : undefined,
        enabled: isOpen && relayed === true && !sendStarted
    });
    // The relayer's methods are still to come while its estimate runs: the row waits for them
    // instead of showing the coin fee first. A disabled query reports `isLoading` too.
    const gaslessPricing = relayed === true && !!call && gasless.isLoading && gasless.isFetching;

    const coinMethod = useMemo<EvmFeeMethod | undefined>(() => {
        const data = coinEstimate.data;
        if (!data) return undefined;
        const coinBalance = nativeAsset ? toBigInt(nativeAsset.balance) : 0n;
        const required = isCoin ? data.feeAmount + data.amount : data.feeAmount;
        return {
            kind: 'coin',
            symbol: data.feeSymbol,
            decimals: data.feeDecimals,
            fee: data.feeAmount,
            available: true,
            insufficient: required > coinBalance
        };
    }, [coinEstimate.data, nativeAsset, isCoin]);

    const relayedMethods = useMemo(
        () =>
            buildTokenAndBatteryMethods({
                estimates: (gasless.data ?? []).filter(e => batteryAllowed || !e.isBattery),
                held: heldAssets,
                sentAssetId: asset.assetId,
                // A MAX send takes its fee out of the balance it sends, so it is never checked against it twice.
                sentAmount: state.isMax ? 0n : state.amount,
                batteryCharges
            }),
        [gasless.data, batteryAllowed, heldAssets, asset.assetId, state, batteryCharges]
    );

    const methods = useMemo(
        () => [
            ...relayedMethods.filter(m => m.kind === 'battery'),
            ...(coinMethod ? [coinMethod] : []),
            ...relayedMethods.filter(m => m.kind === 'token')
        ],
        [relayedMethods, coinMethod]
    );
    const byKey = useMemo(() => new Map(methods.map(m => [keyOf(m), m] as const)), [methods]);

    const sentAmountFor = (method: EvmFeeMethod | undefined): bigint => {
        if (!state.isMax || !method) return state.amount;
        return maxSendAmount({
            balance,
            isCoin,
            method,
            sentAssetId: asset.assetId,
            coinMaxAmount: coinEstimate.data?.amount
        });
    };

    const estimates: FeeMethodEstimate<EvmFeeKey>[] = methods.map(method => {
        const relayedMethod = method.kind !== 'coin';
        return {
            key: keyOf(method),
            title: view.titleOf(method),
            icon: view.iconOf(method),
            fee: undefined,
            text: view.partsOf(method),
            analyticsFeeAsset:
                method.kind === 'battery'
                    ? 'battery_charges'
                    : method.kind === 'token'
                    ? 'gasless'
                    : 'coin',
            isLoading: relayedMethod ? gasless.isLoading : coinEstimate.isLoading,
            isError: relayedMethod ? false : coinEstimate.isError,
            insufficient: method.insufficient || !method.available,
            refetch: () => void (relayedMethod ? gasless.refetch() : coinEstimate.refetch()),
            topUp: view.topUpOf(method)
        };
    });

    const shortfallFor = (selected: FeeMethodEstimate<EvmFeeKey>): Shortfall | undefined => {
        // When no method can pay, the coin shortfall tells the user what to add.
        const noneCanPay = estimates.every(e => e.insufficient);
        const method = noneCanPay ? coinMethod : byKey.get(selected.key);
        if (method?.kind !== 'coin' || !method.insufficient) return undefined;
        if (!nativeAsset) {
            return emptyCoinShortfall(
                state.asset.assetId,
                new BigNumber(method.fee.toString()).shiftedBy(-method.decimals),
                method.symbol
            );
        }
        const required = new BigNumber(
            (isCoin ? method.fee + sentAmountFor(method) : method.fee).toString()
        ).shiftedBy(-nativeAsset.decimals);
        return {
            required: `${formatAmount(required)} ${nativeAsset.symbol}`,
            balance: `${formatAmount(
                new BigNumber(nativeAsset.balance).shiftedBy(-nativeAsset.decimals)
            )} ${nativeAsset.symbol}`,
            buySymbol: nativeAsset.symbol,
            buyAssetId: nativeAsset.assetId
        };
    };

    return (
        <RelayedSendConfirm
            {...props}
            estimates={estimates}
            methodsLoading={relayed === undefined || gaslessPricing}
            pickDefault={list => list.find(e => !e.insufficient)?.key ?? list[0]?.key}
            amountFor={selected =>
                selected
                    ? new BigNumber(sentAmountFor(byKey.get(selected.key)).toString())
                          .shiftedBy(-asset.decimals)
                          .toFixed()
                    : undefined
            }
            send={send}
            canSend={selected => (selected.key === 'external' ? !!input : !!call)}
            shortfallFor={shortfallFor}
            onSend={selected => {
                const method = byKey.get(selected.key);
                if (!method) return;
                const initiatedBy = rampSourceToInitiatedBy(state.from);
                if (method.kind === 'coin') {
                    if (!input) return;
                    gaslessSend.reset();
                    coinSend.mutate({ ...input, initiatedBy });
                    return;
                }
                const amount = sentAmountFor(method);
                const sender = fromWallet?.rawAddress;
                const transfer =
                    sender &&
                    buildEvmTransferCall({
                        sender,
                        assetId: asset.assetId,
                        recipient: state.toAddress,
                        amount
                    });
                if (!transfer || !method.relayerAssetId) return;
                coinSend.reset();
                gaslessSend.mutate({
                    call: transfer,
                    feeAssetId: method.relayerAssetId,
                    feeKind: method.kind,
                    confirmedFee: method.fee,
                    feeSymbol: method.symbol,
                    feeDecimals: method.decimals,
                    assetId: asset.assetId,
                    amount,
                    decimals: asset.decimals,
                    isCoin,
                    isMax: state.isMax,
                    initiatedBy
                });
            }}
        />
    );
};
