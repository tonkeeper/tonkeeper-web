import { FC, ReactNode, useEffect } from 'react';
import BigNumber from 'bignumber.js';

import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { formatAmount, toAmountInput } from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { useAmountEntry } from '../../../../../hooks/useAmountEntry';
import { cn } from '../../../../../libs/css';
import { PerpsDepositAsset } from '../deposit/PerpsDepositAssetCell';
import { PerpsAssetSwitch } from '../PerpsAssetSwitch';
import { PerpsFundingFeeLine, PerpsFundingField, PerpsFundingForm } from '../PerpsFundingForm';

const USD_DECIMALS = 2;

export interface PerpsWithdrawFormProps {
    isOpen: boolean;
    onClose: () => void;
    /** The withdrawable perps balance in USD; unset while the account resolves. */
    available: BigNumber | undefined;
    /** The least the venue pays out, in USD. */
    minimum: BigNumber;
    /** The asset the withdrawal arrives in. */
    asset: PerpsDepositAsset;
    /** Every change of the typed amount, in dollars; the quote follows it. */
    onAmountChange: (amountUsd: BigNumber) => void;
    onChooseAsset: () => void;
    /** What the payout is in the asset, formatted; unset while no quote is on screen. */
    payout?: string;
    fee: PerpsFundingFeeLine;
    onFeeClick: () => void;
    /** The amount has a quote that can be paid. */
    payable: boolean;
    sending: boolean;
    sendError?: string;
    done?: ReactNode;
    onWithdraw: (amountUsd: BigNumber) => void;
}

/**
 * The withdraw screen: the amount in dollars of the perps balance, the asset
 * it is paid out in, the fee line and the Withdraw button.
 */
export const PerpsWithdrawForm: FC<PerpsWithdrawFormProps> = ({
    isOpen,
    onClose,
    available,
    minimum,
    asset,
    onAmountChange,
    onChooseAsset,
    payout,
    fee,
    onFeeClick,
    payable,
    sending,
    sendError,
    done,
    onWithdraw
}) => {
    const { t } = useTranslation();
    const entry = useAmountEntry({
        trimLeadingZeros: true,
        price: undefined,
        decimals: USD_DECIMALS,
        maxAmount: available
    });
    const { amount } = entry;
    const amountKey = amount.toFixed();
    useEffect(() => {
        onAmountChange(new BigNumber(amountKey));
        // The callback is the flow's own and need not be stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [amountKey]);

    const hasAmount = amount.gt(0);
    const insufficient = available !== undefined && amount.gt(available);
    const belowMinimum = hasAmount && amount.lt(minimum);
    const error = insufficient
        ? t('perps_open_insufficient_funds')
        : belowMinimum
        ? t('perps_withdraw_minimum', { amount: minimum.toFixed() })
        : undefined;
    const title = t('perps_withdraw_title');
    const shareOf = (share: number) =>
        (available ?? new BigNumber(0))
            .times(share)
            .decimalPlaces(USD_DECIMALS, BigNumber.ROUND_DOWN);
    const activeShare = [0.25, 0.5, 0.75].find(
        share => !entry.isMax && hasAmount && amount.eq(shareOf(share))
    );

    return (
        <PerpsFundingForm
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            from={
                <PerpsFundingField
                    label={t('perps_form_from_perps')}
                    footer={
                        <span className={cn('truncate', error && 'text-accentRed')}>
                            {error ?? `${t('perps_balance')} ${formatPerpsUsd(available ?? 0)}`}
                        </span>
                    }
                >
                    <div className="flex w-full max-w-full items-baseline gap-1 overflow-hidden">
                        <span className="shrink-0 text-num2 text-textSecondary">$</span>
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
                    </div>
                </PerpsFundingField>
            }
            to={
                <PerpsFundingField label={t('perps_form_to_wallet')}>
                    <span className="min-w-0 flex-1 truncate text-num3 text-textPrimary">
                        {payout ?? `0 ${asset.symbol}`}
                    </span>
                    <PerpsAssetSwitch asset={asset} onClick={onChooseAsset} disabled={sending} />
                </PerpsFundingField>
            }
            fee={hasAmount && !error ? fee : { kind: 'hidden' }}
            onFeeClick={onFeeClick}
            note={t('perps_form_no_keeper_fee')}
            presets={{
                activeShare,
                isMax: entry.isMax,
                disabled: !available || available.lte(0) || sending,
                onShare: share => entry.onSetAmount(shareOf(share)),
                onMax: entry.onToggleMax
            }}
            error={sendError}
            done={done}
            action={{
                label: t('perps_withdraw'),
                disabled: !hasAmount || !!error || !payable,
                loading: sending,
                onClick: () => onWithdraw(amount)
            }}
        />
    );
};

export const withdrawPayoutText = (units: bigint, decimals: number, symbol: string): string =>
    `${formatAmount(new BigNumber(units.toString()).shiftedBy(-decimals))} ${symbol}`;
