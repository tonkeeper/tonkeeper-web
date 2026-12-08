import BigNumber from 'bignumber.js';
import { isPerpsWireDecimal } from './perpsWireDecimal';
import { FiatCurrencies } from '../../entries/fiat';
import {
    formatAmount,
    getNumberLocale,
    getNumberSeparators,
    withCurrency
} from '../../utils/numberFormat';

/*
 * Perps amounts follow the native precision rules; separators, the dollar
 * sign and the K/M/B/T words come from the app language like every other
 * number in the app.
 */

const MINUS = '−';

/** NaN for decimal text that is too long or carries too large an exponent. */
const wireBigNumber = (value: BigNumber.Value): BigNumber => {
    const bn = new BigNumber(value);
    const text = typeof value === 'string' ? value : bn.toString();
    return isPerpsWireDecimal(text) ? bn : new BigNumber(NaN);
};

const usd = (text: string) => withCurrency(text, FiatCurrencies.USD);

const signOf = (value: BigNumber) => (value.isNegative() && !value.isZero() ? MINUS : '');

const digits = (value: BigNumber, decimalPlaces?: number): string => {
    const { decimalSeparator, groupingSeparator } = getNumberSeparators();
    const format = { decimalSeparator, groupSeparator: groupingSeparator, groupSize: 3 };
    return decimalPlaces === undefined
        ? value.toFormat(format)
        : value.toFormat(decimalPlaces, BigNumber.ROUND_HALF_UP, format);
};

/** A single decimal reads as cents: `5.5` → `5.50`. */
const withCents = (value: BigNumber) => digits(value, value.decimalPlaces() === 1 ? 2 : undefined);

const compact = (value: BigNumber) =>
    new Intl.NumberFormat(getNumberLocale(), {
        notation: 'compact',
        maximumFractionDigits: 2
    }).format(value.toNumber());

const UNITS = [1e12, 1e9, 1e6, 1e3];

/**
 * A balance or amount: two decimals from 1, three significant digits below
 * 1, and millions and up shortened. Decimals are cut, never rounded up, so a
 * balance never reads higher than it is.
 */
export const formatPerpsUsd = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    const abs = bn.abs();
    let text: string;
    if (abs.gte(1e6)) {
        const unit = UNITS.find(u => abs.gte(u))!;
        text = compact(abs.div(unit).decimalPlaces(2, BigNumber.ROUND_DOWN).times(unit));
    } else if (abs.gte(1)) {
        text = withCents(abs.decimalPlaces(2, BigNumber.ROUND_DOWN));
    } else {
        const leadingZeros = abs.isZero() ? 0 : -Math.floor(Math.log10(abs.toNumber())) - 1;
        text = withCents(abs.decimalPlaces(Math.min(leadingZeros + 3, 8), BigNumber.ROUND_DOWN));
    }
    return `${signOf(bn)}${usd(text)}`;
};

/**
 * Volume and open interest. Rounds half up, and a value that rounds to
 * 1000 of a unit carries to the next one: `999 999` reads `$1M`, not
 * `$1000K`.
 */
export const formatPerpsUsdShort = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    const abs = bn.abs();
    const unit = UNITS.find(u => abs.gte(u - u / 200_000));
    const text = unit
        ? compact(abs.div(unit).decimalPlaces(2, BigNumber.ROUND_HALF_UP).times(unit))
        : withCents(abs.decimalPlaces(2, BigNumber.ROUND_HALF_UP));
    return `${signOf(bn)}${usd(text)}`;
};

/** `+ $5.20`: PnL and other signed amounts. */
export const formatPerpsSignedUsd = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    const magnitude = formatPerpsUsd(bn.abs());
    if (bn.gt(0)) return `+ ${magnitude}`;
    if (bn.lt(0)) return `${MINUS} ${magnitude}`;
    return magnitude;
};

const priceDigits = (abs: BigNumber): string =>
    digits(
        abs,
        abs.gte(1)
            ? 2
            : Math.min(
                  Math.max(abs.decimalPlaces(6, BigNumber.ROUND_HALF_UP).decimalPlaces() ?? 0, 2),
                  6
              )
    );

/** Two decimals from $1; below that, enough decimals to show the price, up to six. */
export const formatPerpsPrice = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    return `${signOf(bn)}${usd(priceDigits(bn.abs()))}`;
};

/** A price as on the chart's axis: the digits of `formatPerpsPrice`, no currency sign. */
export const formatPerpsAxisPrice = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    return `${signOf(bn)}${priceDigits(bn.abs())}`;
};

/** `+1.25%`, always with two decimals. */
export const formatPerpsPriceChange = (percent: BigNumber.Value): string => {
    const rounded = wireBigNumber(percent).decimalPlaces(2, BigNumber.ROUND_HALF_UP);
    if (!rounded.isFinite()) return '';
    const sign = rounded.gt(0) ? '+' : signOf(rounded);
    return `${sign}${digits(rounded.abs(), 2)}%`;
};

/** `+12.5%`: an ROI, with up to two decimals. */
export const formatPerpsSignedPercent = (percent: BigNumber.Value): string => {
    const rounded = wireBigNumber(percent).decimalPlaces(2, BigNumber.ROUND_HALF_UP);
    if (!rounded.isFinite()) return '';
    const sign = rounded.gt(0) ? '+' : signOf(rounded);
    return `${sign}${digits(rounded.abs())}%`;
};

/**
 * The funding rate, given as the wire's fraction per hour. Rates are small,
 * so it keeps up to eight decimals of the percent.
 */
export const formatPerpsFunding = (rate: BigNumber.Value): string => {
    const percent = wireBigNumber(rate).times(100).decimalPlaces(8, BigNumber.ROUND_HALF_UP);
    if (!percent.isFinite()) return '';
    return `${signOf(percent)}${digits(percent.abs())}%`;
};

/**
 * `10x`, or `2.5x` for a fractional leverage. A Latin x, as on Android: the
 * app font draws `×` small and below the digits.
 */
export const formatPerpsLeverage = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    return `${digits(bn.decimalPlaces(bn.isInteger() ? 0 : 1, BigNumber.ROUND_HALF_UP))}x`;
};

/** A base amount at the market's size precision, never more than eight decimals. */
export const formatPerpsToken = (
    value: BigNumber.Value,
    symbol: string,
    sizeDecimals: number
): string => {
    const decimalPlaces = Math.max(0, Math.min(sizeDecimals, 8));
    return formatAmount(
        wireBigNumber(value).decimalPlaces(decimalPlaces, BigNumber.ROUND_HALF_UP),
        {
            unit: symbol || undefined,
            exact: true
        }
    );
};

/** A trigger price where room is short: `68.15K`, `0.0035`; four significant digits, no currency sign. */
export const formatPerpsPriceShort = (value: BigNumber.Value): string => {
    const bn = wireBigNumber(value);
    if (!bn.isFinite()) return '';
    return new Intl.NumberFormat(getNumberLocale(), {
        notation: 'compact',
        // Fraction digits alone would print a sub-cent price as 0 and two nearby
        // four-digit prices as the same 1.6K.
        maximumSignificantDigits: 4
    }).format(bn.toNumber());
};
