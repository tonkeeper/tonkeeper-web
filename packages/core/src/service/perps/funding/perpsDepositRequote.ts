import type { PerpsDepositProviderFees, PerpsDepositQuote } from './perpsDepositQuote';
import type { PerpsPendingDeposit } from './perpsFundingJournal';

/** How long after confirming a deposit may still be signed. */
export const PERPS_SIGNING_WINDOW_MS = 60_000;

/** The longest wait before a quote on screen is asked for again, however far off its expiry is. */
export const PERPS_MAX_REQUOTE_DELAY_MS = 30_000;
const REQUOTE_BEFORE_EXPIRY_MS = 5_000;
const MIN_REQUOTE_DELAY_MS = 2_000;

/** How much less than its first answer a repeated quote may credit, in basis points. */
const MAX_CREDIT_DROP_BPS = 100n;

/** The moment after which a deposit is no longer signed: a minute from now, and never past the quote. */
export const perpsSigningDeadlineMs = (quoteExpiresAtMs: number, nowMs: number): number =>
    Math.min(nowMs + PERPS_SIGNING_WINDOW_MS, quoteExpiresAtMs);

/** Milliseconds until a quote is asked for again; always bounded above. */
export const perpsRequoteDelayMs = (expiresAtMs: number, nowMs: number): number =>
    Math.min(
        Math.max(expiresAtMs - nowMs - REQUOTE_BEFORE_EXPIRY_MS, MIN_REQUOTE_DELAY_MS),
        PERPS_MAX_REQUOTE_DELAY_MS
    );

/**
 * Whether a stored deposit is the one a fresh, checked quote describes: the
 * same operation payloads, amount, asset and network. The backend's quote id
 * names none of these, so it decides nothing.
 */
export const journaledDepositMatchesQuote = (
    deposit: PerpsPendingDeposit,
    quote: PerpsDepositQuote
): boolean =>
    deposit.transmission.payloadsJson === quote.payloadsJson &&
    deposit.sourceAmountUnits === quote.sourceAmountUnits.toString() &&
    deposit.sourceAssetId.toLowerCase() === quote.sourceAsset.raw.toLowerCase() &&
    deposit.transmission.source.network === quote.sourceAsset.network;

/** The quote a deposit was confirmed on, and the fees it showed. */
export interface PerpsConfirmedTerms {
    readonly route: PerpsDepositQuote['route'];
    readonly provider: PerpsDepositQuote['provider'];
    readonly sourceAssetId: string;
    readonly sourceAmountUnits: bigint;
    readonly creditedUnits: bigint;
    readonly networkFeeUnits?: bigint;
    readonly providerFees?: PerpsDepositProviderFees;
}

const feesNotHigher = (a?: PerpsDepositProviderFees, b?: PerpsDepositProviderFees): boolean => {
    if (!a || !b) return a === b;
    return a.destinationGasUsd.plus(a.providerUsd).gte(b.destinationGasUsd.plus(b.providerUsd));
};

/**
 * Whether a quote asked for after the user confirmed may be signed without
 * showing it: same amount and route, a credit that fell by at most 1%, and
 * fees that did not grow. A fee that cannot be read is not known to be no
 * higher. When neither fee can be read because the payment waits for an
 * approval, and the user acknowledged that, the network fee does not decide.
 */
export const perpsRequoteIsAcceptable = (
    confirmed: PerpsConfirmedTerms,
    next: PerpsConfirmedTerms,
    unknownFeeAcknowledged = false
): boolean => {
    if (
        next.route !== confirmed.route ||
        next.provider !== confirmed.provider ||
        next.sourceAssetId.toLowerCase() !== confirmed.sourceAssetId.toLowerCase() ||
        next.sourceAmountUnits !== confirmed.sourceAmountUnits
    ) {
        return false;
    }
    if (next.creditedUnits * 10_000n < confirmed.creditedUnits * (10_000n - MAX_CREDIT_DROP_BPS)) {
        return false;
    }
    if (next.networkFeeUnits === undefined && confirmed.networkFeeUnits === undefined) {
        if (!unknownFeeAcknowledged) return false;
    } else if (next.networkFeeUnits === undefined || confirmed.networkFeeUnits === undefined) {
        return false;
    } else if (next.networkFeeUnits > confirmed.networkFeeUnits) {
        return false;
    }
    return feesNotHigher(confirmed.providerFees, next.providerFees);
};

/** What a one-tap payment does with a quote that replaced the one on screen. */
export type PerpsRequoteDecision = 'pay' | 'askPriceChanged' | 'waitForTap';

/**
 * A new quote that needs another fee method or a top-up, or that costs more
 * than the one shown, waits for its own tap; one that credits less is shown
 * first; any other is paid as it is.
 */
export const perpsRequoteDecision = (args: {
    shownCreditUnits: bigint;
    nextCreditUnits: bigint;
    feeMethodChanged: boolean;
    needsTopUp: boolean;
    /** The route, the provider or a fee is not what the user was shown. */
    costsMore?: boolean;
}): PerpsRequoteDecision => {
    if (args.feeMethodChanged || args.needsTopUp || args.costsMore) return 'waitForTap';
    return args.nextCreditUnits < args.shownCreditUnits ? 'askPriceChanged' : 'pay';
};
