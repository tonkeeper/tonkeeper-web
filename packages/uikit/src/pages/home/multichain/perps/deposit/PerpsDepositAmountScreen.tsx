import { FC, useEffect } from 'react';
import BigNumber from 'bignumber.js';

import { formatAmount, toAmountInput } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppContext } from '../../../../../hooks/appContext';
import { formatFiatCurrency } from '../../../../../hooks/balance';
import { useTranslation } from '../../../../../hooks/translation';
import { useAmountEntry } from '../../../../../hooks/useAmountEntry';
import IcSwapVertical16 from '../../../../../icons/components/IcSwapVertical16';
import IcSwitch16 from '../../../../../icons/components/IcSwitch16';
import { cn } from '../../../../../libs/css';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { PerpsDepositAsset, PerpsDepositAssetCell } from './PerpsDepositAssetCell';
import { PerpsDepositQuoteSummary, PerpsDepositQuoteView } from './PerpsDepositQuoteSummary';

export interface PerpsDepositAmountScreenProps {
    isOpen: boolean;
    onClose: () => void;
    asset: PerpsDepositAsset;
    /** The amount the field opens with, in the asset's units, as when coming back from the confirmation. */
    initialAmount?: string;
    /** What MAX fills in: the balance less what the route keeps for the network fee. */
    maxAmount: BigNumber | undefined;
    /** A message in place of the balance line, such as the minimum or a short balance. */
    getAmountError?: (amount: BigNumber) => string | undefined;
    quote: PerpsDepositQuoteView;
    /** Every change of the typed amount, in the asset's units; the quote follows it. */
    onAmountChange?: (amount: BigNumber) => void;
    onChooseAsset: () => void;
    onAddFunds: () => void;
    onReview: (amount: BigNumber, isMax: boolean) => void;
}

/**
 * Where the deposit amount is typed, in the asset or in fiat. Mount it with
 * the asset id as `key`: a different asset starts from an empty field.
 */
export const PerpsDepositAmountScreen: FC<PerpsDepositAmountScreenProps> = ({
    isOpen,
    onClose,
    asset,
    initialAmount,
    maxAmount,
    getAmountError,
    quote,
    onAmountChange,
    onChooseAsset,
    onAddFunds,
    onReview
}) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const entry = useAmountEntry({
        trimLeadingZeros: true,
        price: asset.price,
        decimals: asset.decimals,
        maxAmount,
        initialAmount
    });
    const { amount, converted, inFiat, isMax, canFlip } = entry;

    const amountKey = amount.toFixed();
    useEffect(() => {
        onAmountChange?.(new BigNumber(amountKey));
        // The callback is the flow's own and need not be stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [amountKey]);

    const hasAmount = amount.gt(0);
    const amountError = hasAmount ? getAmountError?.(amount) : undefined;
    const canReview = hasAmount && !amountError && quote.kind === 'ready';
    const title = t('perps_deposit_title');

    const flipped = inFiat
        ? `${formatAmount(converted ?? 0)} ${asset.symbol}`
        : formatFiatCurrency(fiat, converted ?? 0);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            topBarTitle={title}
            variant="content"
            mobileHeight="full"
        >
            <div className="flex flex-col pb-4">
                <div className="flex h-[156px] flex-col items-center justify-center rounded-medium bg-backgroundContent px-4">
                    <div className="flex w-full max-w-full items-baseline justify-center gap-2 overflow-hidden">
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
                        <span className="shrink-0 text-num3 text-textSecondary">
                            {inFiat ? fiat : asset.symbol}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={entry.onToggleFiat}
                        disabled={!canFlip}
                        className={cn(
                            'flex max-w-full items-center gap-1 rounded-3xl border-[1.5px] border-solid border-buttonTertiaryBackground px-4 py-2 text-body1 text-textSecondary',
                            canFlip
                                ? 'cursor-pointer transition-colors hover:border-buttonTertiaryBackgroundHighlighted'
                                : 'cursor-default'
                        )}
                    >
                        <span className="min-w-0 truncate">{flipped}</span>
                        {canFlip && <IcSwapVertical16 className="size-4 shrink-0" />}
                    </button>
                </div>

                <div className="flex items-center gap-4 pt-2">
                    <Button
                        variant={isMax ? 'primaryBlue' : 'secondary'}
                        size="small"
                        onClick={entry.onToggleMax}
                        disabled={!maxAmount || maxAmount.lte(0)}
                    >
                        {t('staking_max')}
                    </Button>
                    {amountError ? (
                        <span className="min-w-0 flex-1 text-right text-body2 text-accentRed">
                            {amountError}
                        </span>
                    ) : (
                        <span className="min-w-0 flex-1 truncate text-right text-body2 text-textSecondary">
                            {t('offramp_available_balance', {
                                amount: `${formatAmount(asset.balance)} ${asset.symbol}`
                            })}
                            {' · '}
                            <button
                                type="button"
                                onClick={onAddFunds}
                                className="cursor-pointer text-textAccent transition-opacity duration-100 hover:opacity-80"
                            >
                                {t('wallet_add_funds')}
                            </button>
                        </span>
                    )}
                </div>

                <div className="mt-4 overflow-hidden rounded-medium bg-backgroundContent">
                    <PerpsDepositAssetCell
                        asset={asset}
                        onClick={onChooseAsset}
                        className="pr-[22px]"
                        accessory={<IcSwitch16 className="size-4 shrink-0 text-iconTertiary" />}
                    />
                </div>

                {hasAmount && <PerpsDepositQuoteSummary quote={quote} />}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant={hasAmount ? 'primaryBlue' : 'secondary'}
                        size="large"
                        fullWidth
                        disabled={!canReview}
                        onClick={() => onReview(amount, isMax)}
                    >
                        {!hasAmount
                            ? t('enter_amount_title')
                            : quote.kind === 'unavailable'
                            ? t('multichain_swap_no_quote')
                            : t('perps_deposit_review')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
