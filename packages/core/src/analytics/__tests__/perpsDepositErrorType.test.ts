/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { PerpsDepositQuoteError } from '../../service/perps/funding/perpsDepositQuote';
import { perpsDepositRefusalOf } from '../../service/perps/funding/perpsDepositQuoteService';
import { PerpsApiError } from '../../service/perps/perpsApi';
import { perpsDepositPaymentErrorType, perpsDepositRefusalErrorType } from '../perps';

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
