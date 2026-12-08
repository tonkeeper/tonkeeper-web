import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { perpsAutoCloseLegsPassed } from '@tonkeeper/core/dist/service/perps/perpsAutoClose';
import {
    formatPerpsPrice,
    formatPerpsSignedPercent
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    fromAmountInput,
    toAmountInput,
    withoutLeadingZeros
} from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';
import IcSwapVertical16 from '../../../../../icons/components/IcSwapVertical16';
import { cn } from '../../../../../libs/css';
import { Button } from '../../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../../primitives/Modal';
import { PerpsAutoCloseValue } from './PerpsAutoCloseSheet';
import { PerpsOrderTitle } from './PerpsOrderTitle';

const PERCENT_DECIMALS = 2;
/** The current price itself, then steps away from it on the side a limit order may rest. */
const QUICK_FILLS = [0, 1, 2, 5];

type InputMode = 'price' | 'percent';

const percentOffset = (price: BigNumber, reference: BigNumber) =>
    price.minus(reference).div(reference).times(100);

const signedPercentText = (percent: BigNumber) => {
    const rounded = percent.decimalPlaces(PERCENT_DECIMALS, BigNumber.ROUND_HALF_UP);
    return rounded.isZero() ? '0' : `${rounded.gt(0) ? '+' : '-'}${rounded.abs().toFixed()}`;
};

/**
 * Sets the price a limit order opens at, typed as a price or as a percent off
 * the current price. A long rests at or below the current price and a short
 * at or above it. A price past the take profit or stop loss is refused for a
 * new order; for a resting one the leg it passes is removed first. Mount it
 * when it opens, so that it starts from the price the form holds.
 */
export const PerpsLimitPriceSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    side: 'long' | 'short';
    /** The market's current price; unset until one is known. */
    referencePrice: BigNumber | undefined;
    priceDecimals: number;
    limitPrice?: BigNumber;
    /** The triggers the order holds. */
    autoClose?: PerpsAutoCloseValue;
    /** Whether a price past a trigger is refused or removes that trigger. */
    passedAutoClose?: 'blocks' | 'isRemoved';
    /** Unset where the order's type cannot change, as on a resting order. */
    onChangeOrderType?: () => void;
    onApply: (limitPrice: BigNumber) => void;
}> = ({
    isOpen,
    onClose,
    side,
    referencePrice,
    priceDecimals,
    limitPrice,
    autoClose,
    passedAutoClose = 'blocks',
    onChangeOrderType,
    onApply
}) => {
    const { t } = useTranslation();
    const [text, setText] = useState(limitPrice?.toFixed() ?? '');
    const [mode, setMode] = useState<InputMode>('price');
    const [quickFill, setQuickFill] = useState<number>();
    const isLong = side === 'long';
    const title = t('perps_limit_price_title');

    const priceOf = (value: string, valueMode: InputMode): BigNumber | undefined => {
        const typed = new BigNumber(value.replace('−', '-'));
        if (!typed.isFinite()) return undefined;
        const price =
            valueMode === 'price'
                ? typed
                : referencePrice
                      ?.times(typed.div(100).plus(1))
                      .decimalPlaces(priceDecimals, BigNumber.ROUND_HALF_UP);
        return price?.gt(0) ? price : undefined;
    };
    const textOf = (price: BigNumber, valueMode: InputMode): string =>
        valueMode === 'price'
            ? price.decimalPlaces(priceDecimals, BigNumber.ROUND_HALF_UP).toFixed()
            : referencePrice
            ? signedPercentText(percentOffset(price, referencePrice))
            : '';

    const price = priceOf(text, mode);

    const onInput = (value: string) => {
        const pattern =
            mode === 'price'
                ? new RegExp(`^\\d*([.,]\\d{0,${priceDecimals}})?$`)
                : new RegExp(`^[+\\-−]?\\d*([.,]\\d{0,${PERCENT_DECIMALS}})?$`);
        if (!pattern.test(value) || value.length > 24) return;
        setQuickFill(undefined);
        setText(withoutLeadingZeros(fromAmountInput(value)));
    };

    const onToggleMode = () => {
        const next: InputMode = mode === 'price' ? 'percent' : 'price';
        setText(price ? textOf(price, next) : '');
        setMode(next);
        setQuickFill(undefined);
    };

    const onQuickFill = (percent: number) => {
        if (!referencePrice) return;
        const filled = referencePrice.times(1 + ((isLong ? -1 : 1) * percent) / 100);
        setText(textOf(filled, mode));
        setQuickFill(percent);
    };

    const onWrongSide =
        price !== undefined &&
        referencePrice !== undefined &&
        (isLong ? price.gt(referencePrice) : price.lt(referencePrice));
    const passed = price && perpsAutoCloseLegsPassed({ side, limitPrice: price, ...autoClose });
    const passedLeg =
        passed?.stopLoss && autoClose?.stopLossPrice
            ? {
                  position: t(
                      isLong
                          ? 'perps_limit_price_below_stop_loss'
                          : 'perps_limit_price_above_stop_loss',
                      { amount: formatPerpsPrice(autoClose.stopLossPrice) }
                  ),
                  removal: t('perps_limit_price_stop_loss_removed')
              }
            : passed?.takeProfit && autoClose?.takeProfitPrice
            ? {
                  position: t(
                      isLong
                          ? 'perps_limit_price_above_take_profit'
                          : 'perps_limit_price_below_take_profit',
                      { amount: formatPerpsPrice(autoClose.takeProfitPrice) }
                  ),
                  removal: t('perps_limit_price_take_profit_removed')
              }
            : undefined;
    const blocksOnLeg = passedLeg !== undefined && passedAutoClose === 'blocks';
    const legNotice =
        passedLeg &&
        (passedAutoClose === 'blocks'
            ? passedLeg.position
            : `${passedLeg.position}. ${passedLeg.removal}`);

    const other =
        mode === 'percent'
            ? formatPerpsPrice(price ?? referencePrice ?? 0)
            : price && referencePrice
            ? formatPerpsSignedPercent(percentOffset(price, referencePrice))
            : '0%';

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            variant="content"
            mobileHeight="full"
            topBarTitle={
                <PerpsOrderTitle
                    title={title}
                    price={referencePrice}
                    orderType="limit"
                    withoutOrderType={!onChangeOrderType}
                    onChangeOrderType={onChangeOrderType}
                />
            }
        >
            <div className="flex flex-col pb-4">
                <div className="flex h-[156px] flex-col items-center justify-center rounded-medium bg-backgroundContent px-4">
                    <div className="flex w-full max-w-full items-baseline justify-center gap-1 overflow-hidden">
                        {mode === 'price' && (
                            <span className="shrink-0 text-num1 text-textSecondary">$</span>
                        )}
                        <input
                            value={toAmountInput(text)}
                            onChange={e => onInput(e.target.value)}
                            type="text"
                            autoComplete="off"
                            inputMode={mode === 'price' ? 'decimal' : 'text'}
                            placeholder="0"
                            autoFocus
                            aria-label={title}
                            size={1}
                            className="[field-sizing:content] min-w-[1ch] max-w-full bg-transparent text-num1 text-textPrimary caret-accentBlue outline-none placeholder:text-textPrimary"
                        />
                        {mode === 'percent' && (
                            <span className="shrink-0 text-num1 text-textSecondary">%</span>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onToggleMode}
                        disabled={!referencePrice}
                        className="flex max-w-full cursor-pointer items-center gap-2 rounded-[24px] border-[1.5px] border-solid border-buttonTertiaryBackground px-4 py-2 text-body1 text-textSecondary disabled:cursor-default"
                    >
                        <span className="min-w-0 truncate">{other}</span>
                        <IcSwapVertical16 className="size-4 shrink-0" />
                    </button>
                </div>

                <div className="flex gap-1 pt-2.5">
                    {QUICK_FILLS.map(percent => (
                        <button
                            key={percent}
                            type="button"
                            aria-pressed={quickFill === percent}
                            onClick={() => onQuickFill(percent)}
                            disabled={!referencePrice}
                            className={cn(
                                'h-9 min-w-0 flex-1 cursor-pointer rounded-[18px] border-[1.5px] border-solid border-buttonTertiaryBackground px-2 text-label2 text-textPrimary transition-colors duration-100 disabled:cursor-default',
                                quickFill === percent && 'bg-buttonTertiaryBackground'
                            )}
                        >
                            {percent === 0
                                ? t('perps_limit_price_mid')
                                : `${isLong ? '−' : '+'}${percent}%`}
                        </button>
                    ))}
                </div>

                {(onWrongSide || legNotice) && (
                    <p
                        role="alert"
                        className={cn(
                            'pt-3 text-center text-body2',
                            onWrongSide || blocksOnLeg ? 'text-accentRed' : 'text-accentOrange'
                        )}
                    >
                        {onWrongSide
                            ? t(
                                  isLong
                                      ? 'perps_limit_price_at_or_below'
                                      : 'perps_limit_price_at_or_above'
                              )
                            : legNotice}
                    </p>
                )}
            </div>

            <ModalFooterPortal>
                <ModalFooter>
                    <Button
                        variant="primaryBlue"
                        size="large"
                        fullWidth
                        disabled={!price || onWrongSide || blocksOnLeg}
                        onClick={() => price && onApply(price)}
                    >
                        {t('perps_open_set')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
