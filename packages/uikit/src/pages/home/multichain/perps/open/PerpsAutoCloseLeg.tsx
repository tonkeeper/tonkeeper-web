import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    PerpsAutoCloseFault,
    PerpsAutoCloseLeg as Leg,
    perpsAutoCloseFault
} from '@tonkeeper/core/dist/service/perps/perpsAutoClose';
import { formatPerpsPrice, formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    perpsCutToHundredths,
    perpsTriggerPnlUsd,
    perpsTriggerPriceForRoi,
    perpsTriggerRoiPercent
} from '@tonkeeper/core/dist/service/perps/perpsMath';
import {
    fromAmountInput,
    toAmountInput,
    withoutLeadingZeros
} from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { cn } from '../../../../../libs/css';
import { InputBlock } from '../../../../../primitives/Input';

const ROI_DECIMALS = 2;
const PRESETS: Record<Leg, number[]> = {
    takeProfit: [10, 20, 50, 100],
    stopLoss: [5, 10, 25, 50]
};

/**
 * What the user typed last. The other field follows it, so a percent keeps
 * its meaning while the price moves, and a typed price stays where it is.
 */
export interface PerpsAutoCloseEntry {
    source: 'roi' | 'price';
    text: string;
}

export const EMPTY_AUTO_CLOSE_ENTRY: PerpsAutoCloseEntry = { source: 'roi', text: '' };

export interface PerpsAutoCloseTerms {
    side: 'long' | 'short';
    /**
     * The price a trigger must be on the right side of: the order's price, or
     * an open position's mark. Unset until one is known.
     */
    referencePrice: BigNumber | undefined;
    /** An open position's entry, which its ROI is counted from; a new order's is its reference price. */
    entryPrice?: BigNumber;
    /** An open position's size in the base asset, which its expected profit or loss is counted on. */
    baseSize?: BigNumber;
    /** Unset when neither the venue nor the position size and margin give it: a return on margin cannot be priced. */
    leverage: number | undefined;
    priceDecimals: number;
    liquidationPrice?: BigNumber;
}

const entryPriceOf = (terms: PerpsAutoCloseTerms) => terms.entryPrice ?? terms.referencePrice;

/** The leg's trigger price, at the market's price precision; unset while the leg is empty. */
export const perpsAutoClosePrice = (
    leg: Leg,
    entry: PerpsAutoCloseEntry,
    terms: PerpsAutoCloseTerms
): BigNumber | undefined => {
    if (entry.text === '' || !terms.referencePrice) return undefined;
    const typed = new BigNumber(entry.text);
    if (!typed.isFinite()) return undefined;
    if (entry.source === 'price') return typed;
    const entryPrice = entryPriceOf(terms);
    if (!entryPrice || terms.leverage === undefined) return undefined;
    return perpsTriggerPriceForRoi({
        side: terms.side,
        entryPrice,
        leverage: terms.leverage,
        roiPercent: leg === 'takeProfit' ? typed : typed.negated()
    })?.decimalPlaces(terms.priceDecimals, BigNumber.ROUND_HALF_UP);
};

export const perpsAutoCloseEntryFault = (
    leg: Leg,
    entry: PerpsAutoCloseEntry,
    terms: PerpsAutoCloseTerms
): PerpsAutoCloseFault | undefined => {
    if (entry.text === '' || !terms.referencePrice) return undefined;
    const triggerPrice = perpsAutoClosePrice(leg, entry, terms);
    if (!triggerPrice) return 'notAPrice';
    return perpsAutoCloseFault({
        side: terms.side,
        leg,
        referencePrice: terms.referencePrice,
        triggerPrice,
        liquidationPrice: terms.liquidationPrice
    });
};

const FAULT_TEXT: Record<Leg, Partial<Record<PerpsAutoCloseFault, string>>> = {
    takeProfit: {
        mustBeAbove: 'perps_auto_close_tp_above',
        mustBeBelow: 'perps_auto_close_tp_below'
    },
    stopLoss: {
        mustBeAbove: 'perps_auto_close_sl_above',
        mustBeBelow: 'perps_auto_close_sl_below',
        mustBeAboveLiquidation: 'perps_auto_close_sl_above_liquidation',
        mustBeBelowLiquidation: 'perps_auto_close_sl_below_liquidation'
    }
};

const Field: FC<{
    value: string;
    onChange: (value: string) => void;
    decimals: number;
    prefix: string;
    suffix?: string;
    placeholder: string;
    valid: boolean;
    disabled?: boolean;
}> = ({ value, onChange, decimals, prefix, suffix, placeholder, valid, disabled }) => {
    const [focus, setFocus] = useState(false);
    const filled = value !== '';
    const accepts = (text: string) =>
        new RegExp(`^\\d*([.,]\\d{0,${decimals}})?$`).test(text) && text.length <= 24;

    return (
        <InputBlock focus={focus} valid={valid} noLabel className="min-w-0 flex-1">
            <label className="flex min-w-0 flex-1 cursor-text items-center text-body1 text-textPrimary">
                {filled && <span className="shrink-0">{prefix}</span>}
                <input
                    value={toAmountInput(value)}
                    onChange={e => {
                        if (accepts(e.target.value))
                            onChange(withoutLeadingZeros(fromAmountInput(e.target.value)));
                    }}
                    onFocus={() => setFocus(true)}
                    onBlur={() => setFocus(false)}
                    type="text"
                    autoComplete="off"
                    inputMode="decimal"
                    disabled={disabled}
                    placeholder={placeholder}
                    aria-label={placeholder}
                    size={1}
                    className={cn(
                        'min-w-0 bg-transparent caret-accentBlue outline-none placeholder:text-textSecondary',
                        filled && suffix ? '[field-sizing:content]' : 'flex-1'
                    )}
                />
                {filled && suffix && <span className="shrink-0">{suffix}</span>}
            </label>
        </InputBlock>
    );
};

/**
 * One side of Auto Close: the profit or loss in percent of the margin and the
 * price that gives it, each following the other, with the usual percents one
 * tap away.
 */
export const PerpsAutoCloseLeg: FC<{
    leg: Leg;
    entry: PerpsAutoCloseEntry;
    onChange: (entry: PerpsAutoCloseEntry) => void;
    terms: PerpsAutoCloseTerms;
    /** The position's margin in USD, which the expected profit or loss is a share of. */
    margin: BigNumber;
}> = ({ leg, entry, onChange, terms, margin }) => {
    const { t } = useTranslation();
    const isProfit = leg === 'takeProfit';
    const legSign = isProfit ? '+' : '−';

    const price = perpsAutoClosePrice(leg, entry, terms);
    const fault = perpsAutoCloseEntryFault(leg, entry, terms);
    const entryPrice = entryPriceOf(terms);
    const signedRoi =
        entry.source === 'roi'
            ? entry.text === ''
                ? undefined
                : isProfit
                ? new BigNumber(entry.text)
                : new BigNumber(entry.text).negated()
            : terms.leverage !== undefined && price && entryPrice
            ? perpsTriggerRoiPercent({
                  side: terms.side,
                  entryPrice,
                  leverage: terms.leverage,
                  triggerPrice: price
              })
            : undefined;
    const roi = signedRoi?.abs();
    const roiKnown = terms.leverage !== undefined;
    // A typed price on an open position can sit on the other side of its entry.
    const sign = entry.source === 'price' && signedRoi?.isNegative() ? '−' : legSign;

    const roiText =
        entry.source === 'roi'
            ? entry.text
            : roi?.isFinite()
            ? perpsCutToHundredths(roi).toFixed()
            : '';
    const priceText = entry.source === 'price' ? entry.text : price?.gt(0) ? price.toFixed() : '';

    const faultKey = fault && FAULT_TEXT[leg][fault];
    const expected =
        price && entryPrice && terms.baseSize?.gt(0)
            ? perpsTriggerPnlUsd({
                  side: terms.side,
                  entryPrice,
                  baseAmount: terms.baseSize,
                  triggerPrice: price
              })
            : signedRoi?.isFinite() && margin.gt(0)
            ? margin.times(signedRoi).div(100)
            : undefined;
    const expectedLoss = expected?.isNegative() === true;

    return (
        <section className="flex flex-col">
            <h3 className="py-3 text-label1 text-textPrimary">
                {t(
                    isProfit
                        ? 'perps_auto_close_take_profit_when'
                        : 'perps_auto_close_stop_loss_when'
                )}
            </h3>
            <div className="flex gap-2">
                <Field
                    value={roiText}
                    onChange={text => onChange({ source: 'roi', text })}
                    decimals={ROI_DECIMALS}
                    prefix={sign}
                    suffix="%"
                    placeholder={t(
                        isProfit
                            ? 'perps_auto_close_profit_percent'
                            : 'perps_auto_close_loss_percent'
                    )}
                    valid={!fault}
                    disabled={!roiKnown}
                />
                <Field
                    value={priceText}
                    onChange={text => onChange({ source: 'price', text })}
                    decimals={terms.priceDecimals}
                    prefix="$"
                    placeholder={t('perps_auto_close_price_field')}
                    valid={!fault}
                />
            </div>
            <div className="flex gap-2 pt-3">
                {PRESETS[leg].map(preset => {
                    const selected = entry.source === 'roi' && roi?.eq(preset) === true;
                    return (
                        <button
                            key={preset}
                            type="button"
                            aria-pressed={selected}
                            disabled={!roiKnown}
                            onClick={() =>
                                onChange(
                                    selected
                                        ? EMPTY_AUTO_CLOSE_ENTRY
                                        : { source: 'roi', text: String(preset) }
                                )
                            }
                            className={cn(
                                'h-9 min-w-0 flex-1 cursor-pointer rounded-[16px] disabled:cursor-default disabled:opacity-40 border-[1.5px] border-solid border-buttonTertiaryBackground px-3 text-label2 text-textPrimary transition-colors duration-100',
                                selected && 'bg-buttonTertiaryBackground'
                            )}
                        >
                            {legSign}
                            {preset}%
                        </button>
                    );
                })}
            </div>
            <p
                role={faultKey ? 'alert' : undefined}
                className={cn(
                    'pt-3 text-body3',
                    faultKey ? 'text-accentRed' : 'text-textSecondary'
                )}
            >
                {faultKey
                    ? t(faultKey, {
                          amount: terms.liquidationPrice
                              ? formatPerpsPrice(terms.liquidationPrice)
                              : ''
                      })
                    : expected?.isFinite() && !expected.isZero() && !fault
                    ? t(
                          expectedLoss
                              ? 'perps_auto_close_expected_loss'
                              : 'perps_auto_close_expected_profit',
                          { amount: `${expectedLoss ? '−' : '+'}${formatPerpsUsd(expected.abs())}` }
                      )
                    : t(
                          isProfit
                              ? 'perps_auto_close_take_profit_hint'
                              : 'perps_auto_close_stop_loss_hint'
                      )}
            </p>
        </section>
    );
};
