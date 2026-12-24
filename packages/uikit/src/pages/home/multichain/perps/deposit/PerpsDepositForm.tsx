import { FC, ReactNode, useEffect } from 'react';
import BigNumber from 'bignumber.js';

import { formatAmount, toAmountInput } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppContext } from '../../../../../hooks/appContext';
import { formatFiatCurrency } from '../../../../../hooks/balance';
import { useTranslation } from '../../../../../hooks/translation';
import { useAmountEntry } from '../../../../../hooks/useAmountEntry';
import IcSwapVertical16 from '../../../../../icons/components/IcSwapVertical16';
import { cn } from '../../../../../libs/css';
import { PerpsAssetSwitch } from '../PerpsAssetSwitch';
import { PerpsFundingFeeLine, PerpsFundingField, PerpsFundingForm } from '../PerpsFundingForm';
import { PerpsDepositAsset } from './PerpsDepositAssetCell';

export interface PerpsDepositFormProps {
    isOpen: boolean;
    onClose: () => void;
    asset: PerpsDepositAsset;
    /** What MAX fills in: the balance less what the route keeps for the network fee. */
    maxAmount: BigNumber | undefined;
    /** A message in place of the balance line, such as the minimum or a short balance. */
    amountError?: (amount: BigNumber) => string | undefined;
    /** Every change of the typed amount, in the asset's units, and whether MAX filled it; the quote follows it. */
    onAmountChange: (amount: BigNumber, isMax: boolean) => void;
    onChooseAsset: () => void;
    onAddFunds: () => void;
    /** What reaches the perps account, formatted; unset while no quote is on screen. */
    toAmount?: string;
    /** What one unit of the asset is worth in the perps account, formatted. */
    rate?: string;
    perpsBalance: string;
    fee: PerpsFundingFeeLine;
    onFeeClick: () => void;
    /** What pays the network fee, with its picker; unset while the coin is the only way. */
    feeMethod?: ReactNode;
    /** The amount has a quote that can be paid. */
    payable: boolean;
    sending: boolean;
    /** The settled success row, in place of the button. */
    done?: ReactNode;
    sendError?: string;
    onDeposit: (amount: BigNumber) => void;
}

/**
 * The deposit screen: the amount and the asset it leaves the wallet in, what
 * reaches the perps account, the fee line and the Deposit button. Mount it
 * with the asset id as `key`: a different asset starts from an empty field.
 */
export const PerpsDepositForm: FC<PerpsDepositFormProps> = ({
    isOpen,
    onClose,
    asset,
    maxAmount,
    amountError,
    onAmountChange,
    onChooseAsset,
    onAddFunds,
    toAmount,
    rate,
    perpsBalance,
    fee,
    onFeeClick,
    feeMethod,
    payable,
    sending,
    done,
    sendError,
    onDeposit
}) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const entry = useAmountEntry({
        trimLeadingZeros: true,
        price: asset.price,
        decimals: asset.decimals,
        maxAmount,
        waitForMax: true
    });
    const { amount, converted, inFiat, isMax, maxPending, canFlip } = entry;

    const amountKey = amount.toFixed();
    useEffect(() => {
        onAmountChange(new BigNumber(amountKey), isMax);
        // The callback is the flow's own and need not be stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [amountKey, isMax]);

    // MAX follows the fee method: another method leaves a different amount to send.
    const maxKey = maxAmount?.toFixed();
    useEffect(() => {
        entry.onRefillMax();
        // Only a change of the limit refills; the entry's own functions are new each render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [maxKey]);

    const hasAmount = amount.gt(0);
    const noBalance = asset.balance.lte(0);
    const error = hasAmount ? amountError?.(amount) : undefined;
    const title = t('perps_deposit_title');
    const flipped = inFiat
        ? `${formatAmount(converted ?? 0)} ${asset.symbol}`
        : formatFiatCurrency(fiat, converted ?? 0);
    const shareOf = (share: number) => asset.balance.times(share);
    const activeShare = [0.25, 0.5, 0.75].find(
        share =>
            !isMax &&
            !maxPending &&
            !inFiat &&
            hasAmount &&
            amount.eq(shareOf(share).decimalPlaces(asset.decimals, BigNumber.ROUND_DOWN))
    );

    return (
        <PerpsFundingForm
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            from={
                <PerpsFundingField
                    label={t('perps_form_from_wallet')}
                    footer={
                        <>
                            <button
                                type="button"
                                onClick={entry.onToggleFiat}
                                disabled={!canFlip || sending}
                                className={cn(
                                    'flex min-w-0 items-center gap-1',
                                    canFlip && 'cursor-pointer hover:opacity-80'
                                )}
                            >
                                <span className="min-w-0 truncate">{flipped}</span>
                                {canFlip && <IcSwapVertical16 className="size-4 shrink-0" />}
                            </button>
                            <span className={cn('min-w-0 truncate', error && 'text-accentRed')}>
                                {error ??
                                    t('offramp_available_balance', {
                                        amount: `${formatAmount(asset.balance)} ${asset.symbol}`
                                    })}
                            </span>
                        </>
                    }
                >
                    <div className="flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden">
                        <input
                            value={toAmountInput(entry.input)}
                            onChange={e => entry.onInputChange(e.target.value)}
                            type="text"
                            autoComplete="off"
                            inputMode="decimal"
                            placeholder="0"
                            autoFocus
                            disabled={sending}
                            aria-label={title}
                            size={1}
                            className="[field-sizing:content] min-w-[1ch] max-w-full bg-transparent text-num2 text-textPrimary caret-accentBlue outline-none placeholder:text-textPrimary"
                        />
                        {inFiat && (
                            <span className="shrink-0 text-num3 text-textSecondary">{fiat}</span>
                        )}
                    </div>
                    <PerpsAssetSwitch asset={asset} onClick={onChooseAsset} disabled={sending} />
                </PerpsFundingField>
            }
            to={
                <PerpsFundingField
                    label={t('perps_deposit_to_account')}
                    footer={
                        <>
                            <span className="min-w-0 truncate">{rate}</span>
                            <span className="min-w-0 truncate">
                                {t('perps_balance')} {perpsBalance}
                            </span>
                        </>
                    }
                >
                    <span className="min-w-0 truncate text-num2 text-textPrimary">
                        {toAmount ?? '$0'}
                    </span>
                </PerpsFundingField>
            }
            fee={hasAmount ? fee : { kind: 'hidden' }}
            onFeeClick={onFeeClick}
            feeMethod={feeMethod}
            note={t('perps_form_no_keeper_fee')}
            presets={{
                activeShare,
                isMax: isMax || maxPending,
                disabled: noBalance || sending,
                onShare: share => entry.onSetAmount(shareOf(share)),
                onMax: entry.onToggleMax
            }}
            error={sendError}
            done={done}
            action={
                noBalance
                    ? { label: t('wallet_add_funds'), onClick: onAddFunds }
                    : {
                          label: t('perps_deposit'),
                          disabled: !hasAmount || !!error || !payable,
                          loading: sending,
                          onClick: () => onDeposit(amount)
                      }
            }
        />
    );
};
