import BigNumber from 'bignumber.js';

import { isPerpsWireDecimal } from '../perpsWireDecimal';
import { PerpsTradingError } from './perpsTradingError';

/**
 * Which way a value moves when the market's scale cannot hold all of it. A bound
 * rounds away from what it bounds — a minimum up, a maximum down — so a request
 * the venue would refuse is not let through here; money we might spend rounds
 * down, so we never claim more than there is; everything else goes to the nearest
 * value the scale can hold.
 */
export type PerpsRounding = 'nearest' | 'down' | 'up';

export const INT64_MAX = (1n << 63n) - 1n;

/** The planner's fixed-point scales stop at 10^18, the largest power of ten an int64 holds. */
const MAX_DECIMALS = 18;

const roundingMode = (rounding: PerpsRounding): BigNumber.RoundingMode => {
    switch (rounding) {
        case 'nearest':
            return BigNumber.ROUND_HALF_UP;
        case 'down':
            return BigNumber.ROUND_DOWN;
        case 'up':
            return BigNumber.ROUND_UP;
    }
};

const unrepresentable = (value: unknown) =>
    new PerpsTradingError('validation', `value is not representable: ${String(value)}`);

export const pow10 = (decimals: number): bigint => 10n ** BigInt(decimals);

/** A decimal string as an exact int64 at `decimals`, refusing negatives as the planner does. */
const parse = (decimal: string, decimals: number, rounding: PerpsRounding): bigint => {
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_DECIMALS) {
        throw unrepresentable(decimal);
    }
    if (!isPerpsWireDecimal(decimal)) throw unrepresentable(decimal);
    const value = new BigNumber(decimal);
    if (!value.isFinite()) throw unrepresentable(decimal);
    const scaled = value.shiftedBy(decimals).integerValue(roundingMode(rounding));
    if (scaled.isNegative() && !scaled.isZero()) throw unrepresentable(decimal);
    const result = BigInt(scaled.toFixed(0));
    if (result > INT64_MAX) throw unrepresentable(decimal);
    return result;
};

const scale = (value: number, decimals: number, rounding: PerpsRounding): bigint => {
    if (!Number.isFinite(value) || value < 0) throw unrepresentable(value);
    return parse(value.toFixed(Math.min(decimals + 6, 100)), decimals, rounding);
};

const double = (value: bigint, decimals: number): number => Number(value) / 10 ** decimals;

const optionalDouble = (value: bigint | null | undefined, decimals: number): number | undefined =>
    value === null || value === undefined ? undefined : double(value, decimals);

/**
 * A scaled value as a plain decimal, cut to `maxFractionDigits`. A positive
 * value too small to show keeps its last digit rather than read as zero.
 */
const decimalString = (value: bigint, decimals: number, maxFractionDigits = 8): string => {
    const negative = value < 0n;
    const magnitude = negative ? -value : value;
    const digits = magnitude.toString().padStart(decimals + 1, '0');
    const split = digits.length - decimals;
    const whole = digits.slice(0, split);
    let fraction = digits.slice(split);
    if (fraction.length > maxFractionDigits) {
        fraction = fraction.slice(0, maxFractionDigits);
    }
    fraction = fraction.replace(/0+$/, '');
    if (magnitude > 0n && whole === '0' && fraction === '') {
        fraction = '0'.repeat(Math.max(maxFractionDigits, 1) - 1) + '1';
    }
    const body = fraction === '' ? whole : `${whole}.${fraction}`;
    return negative ? `-${body}` : body;
};

/** A fee in percent as parts per million, rounded up so a fee is never understated. */
const ppm = (percent: string): bigint => {
    const scaled = parse(percent, 10, 'up');
    const divisor = 1_000_000n;
    return scaled / divisor + (scaled % divisor === 0n ? 0n : 1n);
};

const feeRate = (takerPpm: bigint): string => decimalString(takerPpm, 6, 8);

export const PerpsScaled = {
    parse,
    scale,
    double,
    optionalDouble,
    decimalString,
    ppm,
    feeRate
} as const;

/** A whole number from a tk-perps model as the int64 the planner takes. */
export const toInt64 = (value: number, field: string): bigint => {
    if (!Number.isSafeInteger(value)) {
        throw new PerpsTradingError('validation', `${field} is not an integer`);
    }
    return BigInt(value);
};

export const unixMs = (date: Date, field: string): bigint => {
    const ms = date.getTime();
    if (!Number.isFinite(ms)) {
        throw new PerpsTradingError('validation', `${field} is not a valid time`);
    }
    return BigInt(Math.trunc(ms));
};

export const parseRequired = (
    value: string | null | undefined,
    decimals: number,
    field: string,
    rounding: PerpsRounding
): bigint => {
    if (!value) throw new PerpsTradingError('validation', `${field} is missing`);
    try {
        return parse(value, decimals, rounding);
    } catch (e) {
        throw new PerpsTradingError('validation', `${field} is not a valid decimal`, e);
    }
};

export const parseOptional = (
    value: string | null | undefined,
    decimals: number,
    rounding: PerpsRounding
): bigint | undefined => (value ? parse(value, decimals, rounding) : undefined);

export const feePpm = (percent: string | null | undefined, field: string): bigint => {
    if (!percent) throw new PerpsTradingError('validation', `${field} is missing`);
    try {
        return ppm(percent);
    } catch (e) {
        throw new PerpsTradingError('validation', `${field} is not a valid fee`, e);
    }
};

/** `numerator / denominator` rounded toward +∞ (`up`) or −∞ (`down`). */
export const divideRounding = (
    numerator: bigint,
    denominator: bigint,
    rounding: 'up' | 'down'
): bigint => {
    const quotient = numerator / denominator;
    if (numerator % denominator === 0n) return quotient;
    const positive = numerator < 0n === denominator < 0n;
    if (rounding === 'up') return positive ? quotient + 1n : quotient;
    return positive ? quotient : quotient - 1n;
};
