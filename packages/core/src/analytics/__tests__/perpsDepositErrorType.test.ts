/* eslint-disable import/no-extraneous-dependencies */
import BigNumber from 'bignumber.js';
import { describe, expect, it } from 'vitest';

import { PerpsDepositQuoteError } from '../../service/perps/funding/perpsDepositQuote';
import { perpsDepositRefusalOf } from '../../service/perps/funding/perpsDepositQuoteService';
import { PerpsApiError } from '../../service/perps/perpsApi';
import {
    perpsAmountClosedState,
    perpsCanOpenWithFunds,
    perpsConfirmClosedState,
    perpsCanReachMinimum,
    perpsDepositFailureFields,
    perpsOrderFormClosedState,
    perpsDepositPaymentErrorType,
    perpsFundingBalanceBucket,
    perpsHoldsFunds,
    perpsDepositRefusalErrorType,
    perpsPaymentBackendCode
} from '../perps';

const apiError = (status: number | null, reason?: string, retryable = false) =>
    new PerpsApiError(status, {
        code: 'bad_request',
        retryable,
        details: reason ? { reason } : undefined
    });

const quoteErrorType = (error: unknown) =>
    perpsDepositRefusalErrorType(perpsDepositRefusalOf(error));

describe('perps deposit error types', () => {
    it('reports a quote the service will not give as no_quote', () => {
        expect(quoteErrorType(apiError(400, 'quote_rejected'))).toBe('no_quote');
        expect(quoteErrorType(new PerpsDepositQuoteError('echoMismatch'))).toBe('no_quote');
        expect(quoteErrorType(new PerpsDepositQuoteError('malformedPayload'))).toBe('no_quote');
    });

    it('keeps the amount and asset checks out of no_quote', () => {
        expect(quoteErrorType(new PerpsDepositQuoteError('expired'))).toBe('quote_expired');
        expect(quoteErrorType(new PerpsDepositQuoteError('belowGatewayMinimum'))).toBe(
            'below_minimum'
        );
        expect(quoteErrorType(new PerpsDepositQuoteError('unsupportedSourceAsset'))).toBe('failed');
    });

    it('reports a service that is down as service_unavailable', () => {
        expect(quoteErrorType(apiError(503))).toBe('service_unavailable');
        expect(quoteErrorType(apiError(429))).toBe('service_unavailable');
        expect(quoteErrorType(apiError(408))).toBe('service_unavailable');
        expect(quoteErrorType(apiError(400, undefined, true))).toBe('service_unavailable');
        expect(perpsDepositPaymentErrorType(apiError(502))).toBe('service_unavailable');
    });

    it('lets a specific reason win over a retryable mark', () => {
        expect(quoteErrorType(apiError(400, 'insufficient_balance', true))).toBe(
            'insufficient_balance'
        );
        expect(quoteErrorType(apiError(503, 'quote_rejected'))).toBe('no_quote');
    });

    it('keeps a lost connection as failed', () => {
        expect(quoteErrorType(apiError(null))).toBe('failed');
        expect(perpsDepositPaymentErrorType(apiError(null))).toBe('failed');
        expect(quoteErrorType(new Error('x'))).toBe('failed');
    });
});

describe('perps deposit backend codes', () => {
    it('names the reason the service gave', () => {
        expect(perpsDepositRefusalOf(apiError(400, 'invalid_sender_address')).backendCode).toBe(
            'invalid_sender_address'
        );
        expect(perpsPaymentBackendCode(apiError(400, 'quote_rejected'))).toBe('quote_rejected');
    });

    it('falls back to the error code and sends nothing for an error the app finds itself', () => {
        expect(perpsPaymentBackendCode(apiError(400))).toBe('bad_request');
        expect(perpsPaymentBackendCode(new Error('x'))).toBeUndefined();
        expect(perpsDepositRefusalOf(new PerpsDepositQuoteError('expired')).backendCode).toBe(
            undefined
        );
    });
});

describe('perps analytics fields', () => {
    it('perpsHoldsFunds leaves the field out when the balance is unknown', () => {
        expect(perpsHoldsFunds(undefined, 0)).toBeUndefined();
        expect(perpsHoldsFunds(undefined, 2)).toBe(true);
        expect(perpsHoldsFunds('50', 0)).toBe(true);
        expect(perpsHoldsFunds('0', 1)).toBe(true);
        expect(perpsHoldsFunds('0', 0)).toBe(false);
        expect(perpsHoldsFunds('0', undefined)).toBeUndefined();
    });

    it('perpsCanOpenWithFunds ignores open positions', () => {
        expect(perpsCanOpenWithFunds('0')).toBe(false);
        expect(perpsCanOpenWithFunds('0.5')).toBe(true);
        expect(perpsCanOpenWithFunds(undefined)).toBeUndefined();
    });

    it('perpsFundingBalanceBucket sends 0 for a wallet with no funding holding', () => {
        expect(perpsFundingBalanceBucket(0, [])).toBe('0');
        expect(perpsFundingBalanceBucket(2, [])).toBeUndefined();
        expect(perpsFundingBalanceBucket(2, [5, 250])).toBe('100-1k');
    });

    it('maps the last state of a closed top-up', () => {
        expect(perpsAmountClosedState(false, false, false)).toBe('no_amount');
        expect(perpsAmountClosedState(true, true, true)).toBe('error_shown');
        expect(perpsAmountClosedState(true, false, true)).toBe('ready');
        expect(perpsAmountClosedState(true, false, false)).toBe('quote_loading');
        expect(perpsConfirmClosedState(true, true)).toBe('passcode');
        expect(perpsConfirmClosedState(false, true)).toBe('error_shown');
        expect(perpsConfirmClosedState(false, false)).toBe('ready');
    });

    it('perpsDepositFailureFields gates the fields by error type', () => {
        const ctx = { assetId: 'x', spendableUsd: new BigNumber(5), amountUsd: new BigNumber(0.5) };
        const below = perpsDepositFailureFields('below_minimum', {
            ...ctx,
            refusal: { kind: 'belowMinimum', usd: 2 } as never
        });
        expect(below.can_reach_minimum).toBe(true);
        expect(below.amount_bucket).toBe('0-1');
        expect(below).not.toHaveProperty('battery_offered');
        const fee = perpsDepositFailureFields('insufficient_network_fee', ctx);
        expect(fee.battery_offered).toBe(false);
        expect(fee.gasless_offered).toBe(false);
        expect(fee).not.toHaveProperty('can_reach_minimum');
        expect(fee).not.toHaveProperty('battery_sufficient');
    });

    it('perpsDepositFailureFields reports the offered fee methods', () => {
        const ctx = { assetId: 'x' };
        const offered = perpsDepositFailureFields('insufficient_network_fee', {
            ...ctx,
            feeOffers: { batteryOffered: true, batterySufficient: false, gaslessOffered: true }
        });
        expect(offered.battery_offered).toBe(true);
        expect(offered.battery_sufficient).toBe(false);
        expect(offered.gasless_offered).toBe(true);
        const none = perpsDepositFailureFields('insufficient_network_fee', {
            ...ctx,
            feeOffers: { batteryOffered: false, gaslessOffered: false }
        });
        expect(none.battery_offered).toBe(false);
        expect(none).not.toHaveProperty('battery_sufficient');
    });
});

describe('order form and minimum reports', () => {
    it('compares the spendable balance with a known minimum only', () => {
        expect(perpsCanReachMinimum(new BigNumber(10), '10')).toBe(true);
        expect(perpsCanReachMinimum(new BigNumber(9.99), '10')).toBe(false);
        expect(perpsCanReachMinimum(undefined, '10')).toBeUndefined();
        expect(perpsCanReachMinimum(new BigNumber(10), undefined)).toBeUndefined();
    });

    it('names the state the order form was closed in', () => {
        const form = { hasMargin: true, canReview: true };
        expect(perpsOrderFormClosedState({ ...form, errorType: undefined })).toBe('ready');
        expect(perpsOrderFormClosedState({ ...form, errorType: 'below_minimum' })).toBe(
            'below_minimum'
        );
        expect(perpsOrderFormClosedState({ ...form, errorType: undefined, canReview: false })).toBe(
            'not_ready'
        );
        expect(
            perpsOrderFormClosedState({ errorType: undefined, hasMargin: false, canReview: false })
        ).toBe('no_amount');
    });
});
