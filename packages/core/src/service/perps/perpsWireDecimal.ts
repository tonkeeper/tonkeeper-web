/** The longest decimal text taken from the wire. */
export const PERPS_WIRE_DECIMAL_MAX_LENGTH = 64;

/** The largest exponent a decimal from the wire may carry. */
export const PERPS_WIRE_DECIMAL_MAX_EXPONENT = 64;

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?$/;

/** A plain decimal of at most 64 characters whose exponent is at most 64. */
export const isPerpsWireDecimal = (text: string): boolean => {
    if (text.length > PERPS_WIRE_DECIMAL_MAX_LENGTH) return false;
    const match = DECIMAL.exec(text);
    if (!match) return false;
    return match[1] === undefined || Math.abs(Number(match[1])) <= PERPS_WIRE_DECIMAL_MAX_EXPONENT;
};
