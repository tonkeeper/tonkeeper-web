import { FC } from 'react';
import BigNumber from 'bignumber.js';

import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { formatAmount, toAmountInput } from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { useAmountEntry } from '../../../../../hooks/useAmountEntry';
import IcSwitch16 from '../../../../../icons/components/IcSwitch16';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { PerpsDepositAsset, PerpsDepositAssetCell } from '../deposit/PerpsDepositAssetCell';

const USD_DECIMALS = 2;

/**
 * Where a withdrawal is sized, in dollars of the perps balance, and where
 * the asset it is paid out in is chosen. The line under the amount is what
 * that many dollars are in the asset at its current price, before fees.
 */
export const PerpsWithdrawAmountScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    /** The withdrawable perps balance in USD; unset while the account resolves. */
    available: BigNumber | undefined;
    /** The least the venue pays out, in USD. */
    minimum: BigNumber;
    /** The asset the withdrawal arrives in. */
    asset: PerpsDepositAsset;
    initialAmount?: string;
    onChooseAsset?: () => void;
    onReview?: (amountUsd: BigNumber) => void;
}> = ({ isOpen, onClose, available, minimum, asset, initialAmount, onChooseAsset, onReview }) => {
    const { t } = useTranslation();
    const entry = useAmountEntry({
        trimLeadingZeros: true,
        price: undefined,
        decimals: USD_DECIMALS,
        maxAmount: available,
        initialAmount
    });
    const { amount } = entry;
    const hasAmount = amount.gt(0);
    const insufficient = available !== undefined && amount.gt(available);
    const belowMinimum = hasAmount && amount.lt(minimum);
    const title = t('perps_withdraw_title');
    const inAsset = asset.price?.gt(0)
        ? `${formatAmount(amount.div(asset.price))} ${asset.symbol}`
        : undefined;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            topBarTitle={title}
            variant="content"
            mobileHeight="full"
        >
            <div className="flex flex-col pb-4">
                <div className="flex h-[156px] flex-col items-center justify-center gap-1 rounded-medium bg-backgroundContent px-4">
                    <div className="flex w-full max-w-full items-baseline justify-center gap-1 overflow-hidden">
                        <span className="shrink-0 text-num1 text-textSecondary">$</span>
                        <input
                            value={toAmountInput(entry.input)}
                            onChange={e => entry.onInputChange(e.target.value)}
                            type="text"
                            autoComplete="off"
                            inputMode="decimal"
                            placeholder="0"
                            autoFocus
                            aria-label={title}
                            size={1}
                            className="[field-sizing:content] min-w-[1ch] max-w-full bg-transparent text-num1 text-textPrimary caret-accentBlue outline-none placeholder:text-textPrimary"
                        />
                    </div>
                    {inAsset && (
                        <span className="max-w-full truncate rounded-3xl border-[1.5px] border-buttonTertiaryBackground px-4 py-2 text-body1 text-textSecondary">
                            {inAsset}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-4 pt-2">
                    <Button
                        variant={entry.isMax ? 'primaryBlue' : 'secondary'}
                        size="small"
                        onClick={entry.onToggleMax}
                        disabled={!available || available.lte(0)}
                    >
                        {t('staking_max')}
                    </Button>
                    <span className="min-w-0 flex-1 truncate text-right text-body2 text-textSecondary">
                        {insufficient ? (
                            <span className="text-accentRed">
                                {t('perps_open_insufficient_funds')}
                            </span>
                        ) : belowMinimum ? (
                            <span className="text-accentRed">
                                {t('perps_withdraw_minimum', { amount: minimum.toFixed() })}
                            </span>
                        ) : (
                            t('offramp_available_balance', {
                                amount: formatPerpsUsd(available ?? 0)
                            })
                        )}
                    </span>
                </div>

                <div className="mt-4 overflow-hidden rounded-medium bg-backgroundContent">
                    <PerpsDepositAssetCell
                        asset={asset}
                        onClick={onChooseAsset}
                        className="pr-[22px]"
                        accessory={<IcSwitch16 className="size-4 shrink-0 text-iconTertiary" />}
                    />
                </div>
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={!hasAmount || insufficient || belowMinimum}
                        onClick={() => onReview?.(amount)}
                    >
                        {t('perps_deposit_review')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
