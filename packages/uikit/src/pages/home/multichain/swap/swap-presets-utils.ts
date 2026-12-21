import BigNumber from 'bignumber.js';

export const SWAP_PRESET_PERCENTS = [25, 50, 75] as const;

/** The share of a balance a preset fills, rounded down to the asset's decimals. */
export const presetAmount = (balance: BigNumber.Value, percent: number, decimals: number): string =>
    new BigNumber(balance)
        .multipliedBy(percent)
        .div(100)
        .decimalPlaces(decimals, BigNumber.ROUND_DOWN)
        .toFixed();
