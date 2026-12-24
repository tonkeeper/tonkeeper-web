import BigNumber from 'bignumber.js';
import { UserCancelledError } from '../errors/UserCancelledError';
import {
    isPerpsServiceUnavailable,
    PerpsDepositRefusal
} from '../service/perps/funding/perpsDepositQuoteService';
import type { PerpsDepositFeeOffers } from '../service/perps/funding/perpsDepositFeeMethod';
import { PerpsDepositRegistrationError } from '../service/perps/funding/perpsDepositRegistrar';
import { PerpsDepositServiceError } from '../service/perps/funding/perpsDepositService';
import { PerpsOperationError } from '../service/perps/funding/perpsOperationSender';
import { PerpsApiError } from '../service/perps/perpsApi';
import { normalizeAnalyticsAssetId } from './asset-id';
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

/** The reason the Perps service gave for a failed payment, when it answered. */
export const perpsPaymentBackendCode = (error: unknown): string | undefined =>
    error instanceof PerpsApiError ? error.reason ?? error.code : undefined;

/** Whether a Perps account holds funds or positions; undefined while that is not known. */
export const perpsHoldsFunds = (
    availableBalance: string | undefined,
    positionsCount: number | undefined
): boolean | undefined => {
    if (availableBalance !== undefined && new BigNumber(availableBalance).gt(0)) return true;
    if (positionsCount !== undefined && positionsCount > 0) return true;
    if (availableBalance === undefined || positionsCount === undefined) return undefined;
    return false;
};

/** Whether the free funds can open a position; undefined while they are not known. */
export const perpsCanOpenWithFunds = (availableBalance: string | undefined): boolean | undefined =>
    availableBalance === undefined ? undefined : new BigNumber(availableBalance).gt(0);

/**
 * The bucket of the largest holding the top-up can pay from. A wallet with no
 * such holding is `0`; holdings without a dollar value leave it unknown.
 */
export const perpsFundingBalanceBucket = (
    holdingsCount: number,
    usdValues: readonly number[]
): BalanceBucketSchema | undefined => {
    if (holdingsCount === 0) return '0';
    if (usdValues.length === 0) return undefined;
    return balanceBucketOf(Math.max(...usdValues));
};

export type PerpsDepositClosedState = Extract<
    AnalyticsEvent,
    { eventName: 'perps_deposit_closed' }
>['last_state'];

export const perpsAmountClosedState = (
    amountPositive: boolean,
    hasError: boolean,
    quoteReady: boolean
): PerpsDepositClosedState => {
    if (!amountPositive) return 'no_amount';
    if (hasError) return 'error_shown';
    return quoteReady ? 'ready' : 'quote_loading';
};

export type PerpsOrderFormState = Extract<
    AnalyticsEvent,
    { eventName: 'perps_order_form_closed' }
>['last_state'];

export type PerpsOrderFormErrorType = Extract<
    AnalyticsEvent,
    { eventName: 'perps_order_form_error' }
>['error_type'];

export const perpsOrderFormClosedState = (form: {
    errorType: PerpsOrderFormErrorType | undefined;
    hasMargin: boolean;
    canReview: boolean;
}): PerpsOrderFormState => {
    if (form.errorType) return form.errorType;
    if (!form.hasMargin) return 'no_amount';
    return form.canReview ? 'ready' : 'not_ready';
};

/** `passcode` is a cancelled password prompt only. */
export const perpsConfirmClosedState = (
    passcodeCancelled: boolean,
    hasError: boolean
): PerpsDepositClosedState => (passcodeCancelled ? 'passcode' : hasError ? 'error_shown' : 'ready');

export interface PerpsDepositFailureContext {
    assetId: string;
    refusal?: PerpsDepositRefusal;
    backendCode?: string;
    /** What the chosen source can pay: a network's coin without its fee reserve. */
    spendableUsd?: BigNumber;
    amountUsd?: BigNumber;
    /** The ways around the chain coin the fee picker listed; none when it listed only the coin. */
    feeOffers?: PerpsDepositFeeOffers;
}

/** Whether the source can pay the least deposit; undefined while either figure is not known. */
export const perpsCanReachMinimum = (
    spendableUsd: BigNumber | undefined,
    minimumUsd: BigNumber.Value | undefined
): boolean | undefined =>
    spendableUsd && minimumUsd !== undefined ? spendableUsd.gte(minimumUsd) : undefined;

/** The fields of `perps_deposit_failed` that depend on the error and on what the screen holds. */
export const perpsDepositFailureFields = (
    errorType: PerpsDepositErrorType,
    {
        assetId,
        refusal,
        backendCode,
        spendableUsd,
        amountUsd,
        feeOffers
    }: PerpsDepositFailureContext
) => ({
    asset: normalizeAnalyticsAssetId(assetId),
    ...(errorType === 'below_minimum' && {
        can_reach_minimum: perpsCanReachMinimum(
            spendableUsd,
            refusal?.kind === 'belowMinimum' ? refusal.usd : undefined
        ),
        amount_bucket: amountUsd && balanceBucketOf(amountUsd.toNumber())
    }),
    ...(errorType === 'insufficient_network_fee' && {
        battery_offered: feeOffers?.batteryOffered ?? false,
        ...(feeOffers?.batteryOffered && { battery_sufficient: feeOffers.batterySufficient }),
        gasless_offered: feeOffers?.gaslessOffered ?? false
    }),
    backend_code: backendCode ?? refusal?.backendCode
});
