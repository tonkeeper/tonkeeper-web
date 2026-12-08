import { UserCancelledError } from '../errors/UserCancelledError';
import {
    isPerpsServiceUnavailable,
    PerpsDepositRefusal
} from '../service/perps/funding/perpsDepositQuoteService';
import { PerpsDepositRegistrationError } from '../service/perps/funding/perpsDepositRegistrar';
import { PerpsDepositServiceError } from '../service/perps/funding/perpsDepositService';
import { PerpsOperationError } from '../service/perps/funding/perpsOperationSender';
import { PerpsApiError } from '../service/perps/perpsApi';
import type { AnalyticsEvent } from './events';
import type { BalanceBucketSchema } from './generated/models/BalanceBucketSchema';
import type { PerpsEntryPointSchema } from './generated/models/PerpsEntryPointSchema';

export type PerpsEntryPoint = PerpsEntryPointSchema;

type PerpsDepositFailedEvent = Extract<AnalyticsEvent, { eventName: 'perps_deposit_failed' }>;
export type PerpsDepositFailedScreen = PerpsDepositFailedEvent['screen'];
export type PerpsDepositErrorType = PerpsDepositFailedEvent['error_type'];

export type PerpsDepositSourceScreen = Extract<
    AnalyticsEvent,
    { eventName: 'perps_deposit_confirmed' }
>['source_screen'];

const BALANCE_BUCKETS: readonly [number, BalanceBucketSchema][] = [
    [100_000, '100k+'],
    [10_000, '10k-100k'],
    [1_000, '1k-10k'],
    [100, '100-1k'],
    [10, '10-100'],
    [1, '1-10']
];

/** A dollar amount as the range analytics takes instead of the exact figure. */
export const balanceBucketOf = (usd: number): BalanceBucketSchema => {
    if (usd <= 0) return '0';
    return BALANCE_BUCKETS.find(([floor]) => usd >= floor)?.[1] ?? '0-1';
};

/**
 * The error a refused deposit quote shows. `undefined` for a region block,
 * which leaves the flow for the region sheet instead of showing an error.
 */
export const perpsDepositRefusalErrorType = (
    refusal: PerpsDepositRefusal
): PerpsDepositErrorType | undefined => {
    switch (refusal.kind) {
        case 'belowMinimum':
            return 'below_minimum';
        case 'insufficientBalance':
            return 'insufficient_balance';
        case 'accountCreationPending':
            return 'deposit_in_progress';
        case 'addressBlocked':
            return 'address_blocked';
        case 'expired':
            return 'quote_expired';
        case 'regionRestricted':
            return undefined;
        case 'failed':
            if (refusal.cause === 'noQuote') return 'no_quote';
            if (refusal.cause === 'serviceUnavailable') return 'service_unavailable';
            return 'failed';
        default:
            return 'failed';
    }
};

/**
 * The error a failed deposit payment shows. `undefined` for a closed password
 * prompt and for a region block: neither is a deposit error.
 */
export const perpsDepositPaymentErrorType = (error: unknown): PerpsDepositErrorType | undefined => {
    if (
        error instanceof UserCancelledError ||
        (error as Error)?.message === 'Cancel auth request'
    ) {
        return undefined;
    }
    if (error instanceof PerpsApiError) {
        if (error.code === 'region_restricted') return undefined;
        if (error.isAccountCreationPending) return 'deposit_in_progress';
        if (error.reason === 'quote_rejected') return 'no_quote';
        if (isPerpsServiceUnavailable(error)) return 'service_unavailable';
        return 'failed';
    }
    const kind =
        error instanceof PerpsDepositServiceError ||
        error instanceof PerpsOperationError ||
        error instanceof PerpsDepositRegistrationError
            ? error.kind
            : undefined;
    switch (kind) {
        case 'quoteExpired':
        case 'staleAuthorization':
            return 'quote_expired';
        case 'requoted':
            return 'quote_changed';
        case 'insufficientNetworkFee':
        case 'insufficientFunds':
            return 'insufficient_network_fee';
        case 'accountCreationPending':
            return 'deposit_in_progress';
        default:
            return 'failed';
    }
};
