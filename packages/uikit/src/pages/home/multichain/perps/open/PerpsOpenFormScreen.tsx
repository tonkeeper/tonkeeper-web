import { FC, ReactNode, useEffect } from 'react';
import BigNumber from 'bignumber.js';

import {
    formatPerpsLeverage,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { toAmountInput } from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { useAmountEntry } from '../../../../../hooks/useAmountEntry';
import IcChevronRight16 from '../../../../../icons/components/IcChevronRight16';
import IcSwap16 from '../../../../../icons/components/IcSwap16';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { PerpsPendingValue } from '../PerpsConfirmView';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { PerpsOrderTitle } from './PerpsOrderTitle';

const USD_DECIMALS = 2;

/** What the form holds, as its reports need it. */
export interface PerpsOpenFormSnapshot {
    margin: BigNumber;
    /** The typed text and its unit, which change only when the user edits. */
    typed: string;
    isMax: boolean;
    errorType: 'below_minimum' | 'insufficient_balance' | undefined;
    canReview: boolean;
}

export interface PerpsOpenFormScreenProps {
    isOpen: boolean;
    onClose: () => void;
    side: 'long' | 'short';
    /** The market's base asset, such as `BTC`. */
    symbol: string;
    sizeDecimals: number;
    /** The current price in USD; unset until one is known. */
    price: BigNumber | undefined;
    /** The price a limit order opens at; unset for a market order. */
    limitPrice?: BigNumber;
    /** Free funds of the perps account in USD; unset while the account resolves. */
    available: BigNumber | undefined;
    leverage: number;
    /** The least margin in USD the market takes at this leverage. */
    minimumMargin: BigNumber;
    /** The Auto Close row's value, when a target or a stop is set. */
    autoClose?: ReactNode;
    onChangeOrderType?: () => void;
    onChangeLimitPrice?: () => void;
    /** Takes the margin typed, which the sheet's liquidation price is planned with. */
    onChangeLeverage?: (marginUsd: BigNumber) => void;
    /** Takes the margin typed, which the sheet's expected profit and loss come from. */
    onChangeAutoClose?: (marginUsd: BigNumber) => void;
    onDeposit?: () => void;
    onReview?: (marginUsd: BigNumber) => void;
    /** In place of `Long BTC`, for a form that changes a position. */
    title?: string;
    /** The order's type cannot change: the caption shows the price alone. */
    withoutOrderType?: boolean;
    /**
     * A change to an open position's size. A reduce closes the same share of
     * the position as the amount is of `closingUsd`, the amount that closes it,
     * rounded down to whole `baseStep`s of `baseSize` as the venue closes it.
     */
    sizeChange?:
        | { fromUsd: BigNumber; direction: 'add' }
        | {
              fromUsd: BigNumber;
              direction: 'reduce';
              closingUsd: BigNumber;
              baseSize: BigNumber;
              baseStep: BigNumber;
          };
    /**
     * Takes the place of the size line and of the leverage and Auto Close rows,
     * for an amount that changes no size. Called with the amount typed.
     */
    details?: (amountUsd: BigNumber) => ReactNode;
    /** Under the details; Review stays off while it is set. */
    warning?: string;
    /** In place of `Insufficient funds`, when what caps the amount is not the balance. */
    exceedsText?: string;
    /** Why `available` could not be read; shown in its place. */
    availableError?: string;
    onSnapshot?: (snapshot: PerpsOpenFormSnapshot) => void;
}

const RowValue: FC<{ children: ReactNode }> = ({ children }) => (
    <span className="inline-flex items-center justify-end gap-1.5">
        {children}
        <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />
    </span>
);

/** Less than a cent short of the whole amount closes the whole position, as the native apps do. */
const perpsRemainingSize = (
    change: { fromUsd: BigNumber; closingUsd: BigNumber; baseSize: BigNumber; baseStep: BigNumber },
    amount: BigNumber
) => {
    const { fromUsd, closingUsd, baseSize, baseStep } = change;
    if (!closingUsd.gt(0) || closingUsd.minus(amount).abs().lt(0.01)) return new BigNumber(0);
    if (!baseSize.gt(0)) {
        return BigNumber.max(0, fromUsd.times(new BigNumber(1).minus(amount.div(closingUsd))));
    }
    const share = baseSize.times(amount).div(closingUsd);
    const closed = baseStep.gt(0)
        ? share.div(baseStep).integerValue(BigNumber.ROUND_FLOOR).times(baseStep)
        : share;
    return BigNumber.max(0, fromUsd.times(baseSize.minus(closed)).div(baseSize));
};

/**
 * Where a position is sized: the margin in dollars, the size it buys at the
 * leverage, and the rows that lead to the leverage and Auto Close sheets.
 */
export const PerpsOpenFormScreen: FC<PerpsOpenFormScreenProps> = ({
    isOpen,
    onClose,
    side,
    symbol,
    sizeDecimals,
    price: currentPrice,
    limitPrice,
    available,
    leverage,
    minimumMargin,
    autoClose,
    onChangeOrderType,
    onChangeLimitPrice,
    onChangeLeverage,
    onChangeAutoClose,
    onDeposit,
    onReview,
    title: titleOverride,
    withoutOrderType,
    sizeChange,
    details,
    warning,
    exceedsText,
    availableError,
    onSnapshot
}) => {
    const { t } = useTranslation();
    const price = limitPrice ?? currentPrice;
    // The amount is the margin in USD; flipped, the field takes the size in the base asset instead.
    const entry = useAmountEntry({
        trimLeadingZeros: true,
        price: price?.gt(0) ? new BigNumber(leverage).div(price) : undefined,
        decimals: USD_DECIMALS,
        fiatDecimals: sizeDecimals,
        maxAmount: available
    });
    const inBase = entry.inFiat;

    const margin = entry.amount;
    const hasMargin = margin.gt(0);
    const sizeUsd = margin.multipliedBy(leverage);
    const size = sizeChange
        ? `${formatPerpsUsd(sizeChange.fromUsd)} → ${formatPerpsUsd(
              sizeChange.direction === 'add'
                  ? sizeChange.fromUsd.plus(sizeUsd)
                  : perpsRemainingSize(sizeChange, margin)
          )}`
        : formatPerpsUsd(sizeUsd);

    const insufficient = available !== undefined && margin.gt(available);
    const belowMinimum = hasMargin && margin.lt(minimumMargin);
    const canReview =
        hasMargin && available !== undefined && !insufficient && !belowMinimum && !warning;
    const errorType = belowMinimum
        ? 'below_minimum'
        : insufficient
        ? 'insufficient_balance'
        : undefined;
    const typed = `${entry.input}:${inBase}`;
    const marginKey = margin.toFixed();
    useEffect(() => {
        onSnapshot?.({ margin, typed, isMax: entry.isMax, errorType, canReview });
        // `marginKey` stands for `margin`, which is a new object on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [marginKey, typed, entry.isMax, errorType, canReview, onSnapshot]);
    const title = titleOverride ?? `${t(side === 'long' ? 'perps_long' : 'perps_short')} ${symbol}`;

    const depositLink = (
        <button
            type="button"
            onClick={onDeposit}
            className="cursor-pointer text-textAccent transition-opacity duration-100 hover:opacity-80"
        >
            {t('perps_deposit')}
        </button>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            variant="content"
            mobileHeight="full"
            topBarTitle={
                <PerpsOrderTitle
                    title={title}
                    price={price}
                    priceKind={limitPrice ? 'order' : 'current'}
                    orderType={limitPrice ? 'limit' : 'market'}
                    onChangePrice={limitPrice ? onChangeLimitPrice : undefined}
                    onChangeOrderType={onChangeOrderType}
                    withoutOrderType={withoutOrderType}
                />
            }
        >
            <div className="flex flex-col pb-4">
                <div className="flex h-[140px] flex-col items-center justify-center rounded-medium bg-backgroundContent px-4">
                    <div className="flex w-full max-w-full items-baseline justify-center gap-1 overflow-hidden">
                        {!inBase && (
                            <span className="shrink-0 text-num1 text-textSecondary">$</span>
                        )}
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
                        {inBase && (
                            <span className="shrink-0 text-num1 text-textSecondary">{symbol}</span>
                        )}
                    </div>
                    {!details && (
                        <button
                            type="button"
                            onClick={entry.onToggleFiat}
                            disabled={!entry.canFlip}
                            className="flex max-w-full cursor-pointer items-center gap-1 px-4 text-body1 text-textSecondary disabled:cursor-default"
                        >
                            <span className="min-w-0 truncate">
                                {inBase
                                    ? `${t('perps_open_margin')} ${formatPerpsUsd(margin)}`
                                    : `${t('perps_open_size')} ${size}`}
                            </span>
                            {entry.canFlip && <IcSwap16 className="size-4 shrink-0" />}
                        </button>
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
                        {belowMinimum ? (
                            <span className="text-accentRed">
                                {t('perps_open_minimum_margin', {
                                    amount: formatPerpsUsd(minimumMargin)
                                })}
                            </span>
                        ) : insufficient ? (
                            <span className="text-accentRed">
                                {exceedsText ?? t('perps_open_insufficient_funds')}
                            </span>
                        ) : available === undefined && availableError ? (
                            <span className="text-accentRed">{availableError}</span>
                        ) : available === undefined ? (
                            <PerpsPendingValue />
                        ) : (
                            t('offramp_available_balance', {
                                amount: formatPerpsUsd(available)
                            })
                        )}
                        {!belowMinimum && onDeposit && (
                            <>
                                {' · '}
                                {depositLink}
                            </>
                        )}
                    </span>
                </div>

                {details ? (
                    <div className="mt-4">
                        {details(margin)}
                        {warning && (
                            <p role="alert" className="px-1 pt-3 text-body2 text-accentRed">
                                {warning}
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="mt-4 overflow-hidden rounded-medium bg-backgroundContent">
                        {onChangeLeverage ? (
                            <button
                                type="button"
                                onClick={() => onChangeLeverage(margin)}
                                className="block w-full cursor-pointer text-left"
                            >
                                <MultichainDetailCell
                                    label={t('perps_open_leverage')}
                                    value={<RowValue>{formatPerpsLeverage(leverage)}</RowValue>}
                                    last={!onChangeAutoClose}
                                />
                            </button>
                        ) : (
                            <MultichainDetailCell
                                label={t('perps_open_leverage')}
                                value={formatPerpsLeverage(leverage)}
                                last={!onChangeAutoClose}
                            />
                        )}
                        {onChangeAutoClose && (
                            <button
                                type="button"
                                onClick={() => onChangeAutoClose(margin)}
                                className="block w-full cursor-pointer text-left"
                            >
                                <MultichainDetailCell
                                    label={t('perps_open_auto_close')}
                                    value={
                                        <RowValue>
                                            {autoClose ?? (
                                                <span className="text-textAccent">
                                                    {t('perps_open_set')}
                                                </span>
                                            )}
                                        </RowValue>
                                    }
                                    last
                                />
                            </button>
                        )}
                    </div>
                )}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={!canReview}
                        onClick={() => onReview?.(margin)}
                    >
                        {t('perps_deposit_review')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
