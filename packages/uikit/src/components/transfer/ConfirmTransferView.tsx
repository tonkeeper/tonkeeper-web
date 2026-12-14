import { AssetAmount } from '@tonkeeper/core/dist/entries/crypto/asset/asset-amount';
import { RecipientData } from '@tonkeeper/core/dist/entries/send';
import React, {
    FC,
    PropsWithChildren,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import { useEstimateTransfer } from '../../hooks/blockchain/useEstimateTransfer';
import { useSendTransfer } from '../../hooks/blockchain/useSendTransfer';
import { TransferInitiatedBy } from '../../hooks/analytics/events-hooks';
import {
    SendFrom,
    useAssetAmountSendContext,
    useSendEmulationAnalytics
} from '../../hooks/analytics/send';
import { ConfirmView, ConfirmViewButtonsSlot } from './ConfirmView';
import {
    TonSenderChoiceUserAvailable,
    useAvailableTonSendersChoices
} from '../../hooks/blockchain/useSender';
import {
    TonAsset,
    tonAssetAddressToString
} from '@tonkeeper/core/dist/entries/crypto/asset/ton-asset';
import { TON_ASSET, TON_USDT_ASSET } from '@tonkeeper/core/dist/entries/crypto/asset/constants';
import { useAssetWeiBalance } from '../../state/home';
import { JettonEncoder } from '@tonkeeper/core/dist/service/ton-blockchain/encoder/jetton-encoder';
import BigNumber from 'bignumber.js';
import { RatesApi } from '@tonkeeper/core/dist/tonApiV2';
import { isTonAsset } from '@tonkeeper/core/dist/entries/crypto/asset/asset';
import { useQuery } from '@tanstack/react-query';
import { shiftedDecimals } from '@tonkeeper/core/dist/utils/balance';
import { useActiveApi } from '../../state/wallet';
import {
    TronSenderOption,
    useAvailableTronSendersChoices
} from '../../hooks/blockchain/sender/useTronSender';
import { AllChainsSenderType, isTronSenderOption } from '../../hooks/blockchain/sender/sender-type';
import { Button } from '../fields/Button';
import { ExclamationMarkCircleIcon } from '../Icon';
import { useTranslation } from '../../hooks/translation';
import { useTopUpTronFeeBalanceNotification } from '../modals/TopUpTronFeeBalanceNotificationControlled';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { NotEnoughBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBalanceError';
import { NotEnoughGaslessBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughGaslessBalanceError';

const gaslessApproximateFee = (asset: TonAsset, tokenToTonRate: number) => {
    const k = asset.id === TON_USDT_ASSET.id ? 0.9 : 0.5;

    const relativeAmount = shiftedDecimals(
        new BigNumber(JettonEncoder.jettonTransferAmount.toString())
    )
        .multipliedBy(1.2)
        .div(k)
        .div(tokenToTonRate);

    return AssetAmount.fromRelativeAmount({ asset: asset, amount: relativeAmount });
};

/**
 * Keeps `value` as it was before the send started. The send changes balances,
 * so a fee priced again afterwards can read "Insufficient funds" on a
 * transfer that went through.
 */
function useFrozenWhile<T>(value: T, frozen: boolean): T {
    const kept = useRef(value);
    if (!frozen) kept.current = value;
    return kept.current;
}

export const ConfirmTransferView: FC<
    PropsWithChildren<{
        recipient: RecipientData;
        assetAmount: AssetAmount;
        isMax: boolean;
        onBack?: () => void;
        onClose: (confirmed?: boolean) => void;
        fitContent?: boolean;
        initiatedBy?: TransferInitiatedBy;
        sendFrom?: SendFrom;
    }>
> = ({ isMax, assetAmount, initiatedBy, sendFrom, ...rest }) => {
    const { t } = useTranslation();
    const { onOpen: openTopUpTronFeeBalanceNotification } = useTopUpTronFeeBalanceNotification();

    const api = useActiveApi();
    const operationType = useMemo(() => {
        return {
            type: 'transfer',
            asset: assetAmount.asset as TonAsset
        } as const;
    }, [assetAmount.asset]);
    const assetWeiBalance = useAssetWeiBalance(assetAmount.asset);
    /**
     * for MAX button jettons gasless
     */
    const [assetAmountPatched, setAssetAmountPatched] = useState<AssetAmount>(assetAmount);
    const isTonBlockchainAssetTransfer = isTonAsset(assetAmount.asset);

    const { data: availableTonSendersChoices } = useAvailableTonSendersChoices(operationType);
    const { data: availableTronSendersChoices } = useAvailableTronSendersChoices(
        rest.recipient.address.address,
        assetAmount
    );
    const [isBatteryUnavailable, setIsBatteryUnavailable] = useState(false);
    const [isGaslessUnavailable, setIsGaslessUnavailable] = useState(false);
    const availableTonSenderChoicesFiltered = useMemo(
        () =>
            availableTonSendersChoices?.filter(
                choice =>
                    !(isBatteryUnavailable && choice.type === 'battery') &&
                    !(isGaslessUnavailable && choice.type === 'gasless')
            ),
        [availableTonSendersChoices, isBatteryUnavailable, isGaslessUnavailable]
    );
    const availableSenderChoices = isTonBlockchainAssetTransfer
        ? availableTonSenderChoicesFiltered
        : availableTronSendersChoices;

    const [selectedSenderType, setSelectedSenderType] = useState<AllChainsSenderType>();

    const onSenderTypeChange = useCallback(
        (type: AllChainsSenderType) => {
            const choice = (
                availableSenderChoices as
                    | (TonSenderChoiceUserAvailable | TronSenderOption)[]
                    | undefined
            )?.find(c => c.type === type);

            if (!choice) {
                return;
            }

            if (!isTronSenderOption(choice) || choice.isEnoughBalance) {
                return setSelectedSenderType(type);
            }
        },
        [availableSenderChoices]
    );

    const [sendStarted, setSendStarted] = useState(false);
    const estimation = useEstimateTransfer({
        recipient: rest.recipient,
        amount: assetAmountPatched,
        isMax,
        senderType: selectedSenderType,
        enabled: !sendStarted
    });
    const mutation = useSendTransfer({
        recipient: rest.recipient,
        amount: assetAmountPatched,
        isMax,
        estimation: estimation.data!,
        senderType: selectedSenderType!,
        initiatedBy,
        from: sendFrom
    });
    const sendAnalyticsContext = useAssetAmountSendContext(sendFrom, assetAmountPatched);
    useSendEmulationAnalytics({
        context: sendAnalyticsContext,
        active: true,
        pending: estimation.isFetching,
        failed: estimation.isError,
        error: estimation.error
    });

    const availableTonSenderChoicesFilteredKey = JSON.stringify(availableTonSenderChoicesFiltered);
    const availableTronSendersChoicesKey = JSON.stringify(availableTronSendersChoices);

    useEffect(() => {
        setIsBatteryUnavailable(false);
        setIsGaslessUnavailable(false);
    }, [rest.recipient, assetAmount, isMax]);

    // A jetton that can't cover its own gasless commission drops out of the fee methods, and the
    // fee moves to the next one (Battery, then TON), as in the native apps.
    useEffect(() => {
        if (
            selectedSenderType !== 'gasless' ||
            !(
                estimation.error instanceof NotEnoughGaslessBalanceError ||
                estimation.error instanceof NotEnoughBalanceError
            )
        ) {
            return;
        }

        setIsGaslessUnavailable(true);
        const next = availableTonSenderChoicesFiltered?.find(choice => choice.type !== 'gasless');
        setSelectedSenderType(next?.type ?? 'external');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedSenderType, estimation.error]);

    useEffect(() => {
        if (
            selectedSenderType !== 'battery' ||
            !(estimation.error instanceof NotEnoughBatteryBalanceError)
        ) {
            return;
        }

        setIsBatteryUnavailable(true);
        setSelectedSenderType('external');
    }, [selectedSenderType, estimation.error]);

    useEffect(() => {
        if (!mutation.isIdle || !isTonBlockchainAssetTransfer || selectedSenderType) {
            return;
        }

        if (availableTonSenderChoicesFiltered) {
            setSelectedSenderType(availableTonSenderChoicesFiltered[0].type);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        selectedSenderType,
        isTonBlockchainAssetTransfer,
        availableTonSenderChoicesFilteredKey,
        mutation.isIdle
    ]);
    useEffect(() => {
        if (!mutation.isIdle || isTonBlockchainAssetTransfer || selectedSenderType) {
            return;
        }

        const choice = availableTronSendersChoices?.find(c => c.isEnoughBalance);
        if (choice?.isEnoughBalance) {
            return setSelectedSenderType(choice.type);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        selectedSenderType,
        isTonBlockchainAssetTransfer,
        availableTronSendersChoicesKey,
        mutation.isIdle
    ]);

    const assetAddress = isTonAsset(assetAmount.asset)
        ? tonAssetAddressToString((assetAmount.asset as TonAsset).address)
        : undefined;
    const shouldPatchAmount =
        assetAddress !== TON_ASSET.address &&
        isMax &&
        selectedSenderType === 'gasless' &&
        isTonAsset(assetAmount.asset) &&
        assetWeiBalance;

    const tokenToTonRate = useQuery(
        [
            'current-token-to-ton-rate',
            tonAssetAddressToString((assetAmount.asset as TonAsset).address)
        ],
        async () => {
            const response = await new RatesApi(api.tonApiV2).getRates({
                tokens: [assetAddress!],
                currencies: ['TON']
            });

            return Object.values(response.rates)[0].prices!.TON;
        },
        {
            enabled: !!shouldPatchAmount
        }
    );

    const assetWeiBalanceKey = assetWeiBalance?.toFixed(0);

    useEffect(() => {
        if (!shouldPatchAmount) {
            return setAssetAmountPatched(assetAmount);
        }

        if (!tokenToTonRate.data) {
            return;
        }

        const fee = gaslessApproximateFee(assetAmount.asset as TonAsset, tokenToTonRate.data);
        setAssetAmountPatched(
            new AssetAmount({
                asset: assetAmount.asset,
                weiAmount: assetWeiBalance.minus(fee.weiAmount)
            })
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isMax, assetAmount, selectedSenderType, assetWeiBalanceKey, tokenToTonRate.data]);

    useEffect(() => {
        if (mutation.isLoading || mutation.data === true) setSendStarted(true);
        else if (mutation.isIdle || mutation.isError || mutation.data === false)
            setSendStarted(false);
    }, [mutation.isLoading, mutation.isIdle, mutation.isError, mutation.data]);

    const shown = useFrozenWhile(
        {
            estimation,
            assetAmount: assetAmountPatched,
            selectedSenderType,
            availableSenderChoices
        },
        sendStarted || mutation.isLoading || mutation.data === true
    );

    const noAvailableTronSenders = (
        shown.availableSenderChoices as (TonSenderChoiceUserAvailable | TronSenderOption)[]
    )?.every(c => isTronSenderOption(c) && !c.isEnoughBalance);

    return (
        <ConfirmView
            estimation={shown.estimation}
            {...mutation}
            {...rest}
            assetAmount={shown.assetAmount}
            selectedSenderType={shown.selectedSenderType}
            onSenderTypeChange={onSenderTypeChange}
            availableSendersOptions={shown.availableSenderChoices}
        >
            {noAvailableTronSenders && (
                <ConfirmViewButtonsSlot>
                    <div className="flex w-full flex-col items-center gap-1.5">
                        <ExclamationMarkCircleIcon className="min-h-8 min-w-8 text-accentRed" />
                        <span className="text-label2 text-accentRed">
                            {t('send_confirm_tron_no_enough_balance_for_fee_error')}
                        </span>
                        <Button
                            size="large"
                            marginTop
                            primary
                            fullWidth
                            onClick={() => {
                                rest.onClose();
                                openTopUpTronFeeBalanceNotification();
                            }}
                        >
                            {t('tron_fee_banner_fee_options')}
                        </Button>
                    </div>
                </ConfirmViewButtonsSlot>
            )}
        </ConfirmView>
    );
};
