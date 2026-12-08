export const PERPS_USDC_DECIMALS = 6;

/** The gateway accepts less and Lighter then never credits it. */
export const PERPS_GATEWAY_MINIMUM_USDC_UNITS = 1_000_000n;

export class PerpsFundingAmountError extends Error {
    constructor(readonly kind: 'malformed' | 'tooPrecise', readonly value: string) {
        super(`perps funding amount ${kind}: ${value}`);
        this.name = 'PerpsFundingAmountError';
    }
}

const DIGITS = /^[0-9]+$/;

/**
 * Smallest-unit integers as the API writes them: plain digits, no sign, no
 * exponent, no separators. `BigInt` alone would accept forms the contract
 * does not.
 */
export const fundingIntegerUnits = (value: string): bigint => {
    if (typeof value !== 'string' || !DIGITS.test(value)) {
        throw new PerpsFundingAmountError('malformed', String(value));
    }
    return BigInt(value);
};

/**
 * Whole tokens as plain digits with at most `decimals` fraction digits. The
 * amounts here end up inside a signature or a calldata, so they stay string
 * and integer work: a float or a locale-aware formatter could change what
 * the wallet signs.
 */
export const fundingDeclaredAmount = (units: bigint, decimals: number): string => {
    if (decimals <= 0) return units.toString();
    const padded = units.toString().padStart(decimals + 1, '0');
    const integerPart = padded.slice(0, padded.length - decimals);
    const fraction = padded.slice(padded.length - decimals).replace(/0+$/, '');
    return fraction ? `${integerPart}.${fraction}` : integerPart;
};

export const fundingUnitsOfAmount = (declaredAmount: string, decimals: number): bigint => {
    const parts = declaredAmount.split('.');
    const [integerPart, fraction = ''] = parts;
    if (
        parts.length > 2 ||
        (!integerPart && !fraction) ||
        (integerPart && !DIGITS.test(integerPart)) ||
        (fraction && !DIGITS.test(fraction))
    ) {
        throw new PerpsFundingAmountError('malformed', declaredAmount);
    }
    if (fraction.length > decimals) {
        throw new PerpsFundingAmountError('tooPrecise', declaredAmount);
    }
    return BigInt(integerPart + fraction.padEnd(decimals, '0') || '0');
};
