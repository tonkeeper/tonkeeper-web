import type {
    PerpsMarginChangeDirection,
    PerpsPendingLimitOrderChange,
    PerpsSizeChangeDirection
} from './perpsTradingModels';

const reaches = (amount: number, expected: number): boolean =>
    amount + Math.max(0.000000001, Math.abs(expected) * 1e-9) >= expected;

/** Without `expectedDelta` any move in the direction counts. */
const sizeMoved = (args: {
    current: number;
    before: number;
    direction: PerpsSizeChangeDirection;
    expectedDelta?: number;
}): boolean => {
    const observed =
        args.direction === 'add' ? args.current - args.before : args.before - args.current;
    if (!(observed > 0)) return false;
    return args.expectedDelta === undefined || reaches(observed, args.expectedDelta);
};

const closeMoved = (current: number, before: number): boolean => current < before;

const marginMoved = (args: {
    current: number;
    before: number;
    amountUsd: number;
    direction: PerpsMarginChangeDirection;
}): boolean => {
    const observedDelta = args.current - args.before;
    // UpdateMargin is scaled to 1e-6 USDC. Allow only wire-rounding noise;
    // a half-amount threshold can turn unrelated funding/margin drift into success.
    const tolerance = Math.max(0.000001, Math.abs(args.amountUsd) * 1e-9);
    const requiredDelta = Math.max(0, args.amountUsd - tolerance);
    return args.direction === 'add'
        ? observedDelta >= requiredDelta
        : -observedDelta >= requiredDelta;
};

export const PerpsChangeSettlement = { reaches, sizeMoved, closeMoved, marginMoved } as const;

const pricesMatch = (lhs: number, rhs: number): boolean =>
    Math.abs(lhs - rhs) <= Math.max(1e-9, Math.max(Math.abs(lhs), Math.abs(rhs)) * 1e-12);

const activeOrderConfirms = (change: PerpsPendingLimitOrderChange, price: number): boolean =>
    change.kind === 'modify' &&
    change.limitPrice !== undefined &&
    pricesMatch(price, change.limitPrice);

export const PerpsLimitOrderChangeSettlement = { activeOrderConfirms, pricesMatch } as const;
