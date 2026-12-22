/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import {
    broadcastRequestError,
    isBroadcastOutcomeUnknown,
    markBroadcastOutcomeUnknown
} from '../broadcastOutcome';

const httpError = (status: number) =>
    Object.assign(new Error('Response returned an error code'), {
        response: new Response('{"error":"reason"}', { status })
    });

describe('broadcastRequestError', () => {
    it.each([400, 403, 429])('reads a %i answer as a refusal', async status => {
        const error = await broadcastRequestError(httpError(status));
        expect(isBroadcastOutcomeUnknown(error)).toBe(false);
        expect(error).toMatchObject({ status, serverMessage: 'reason' });
    });

    it.each([408, 500, 502])('leaves the outcome open after a %i answer', async status => {
        expect(isBroadcastOutcomeUnknown(await broadcastRequestError(httpError(status)))).toBe(
            true
        );
    });

    it('leaves the outcome open when no answer came', async () => {
        const error = new TypeError('Failed to fetch');
        expect(await broadcastRequestError(error)).toBe(error);
        expect(isBroadcastOutcomeUnknown(error)).toBe(true);
    });
});

describe('isBroadcastOutcomeUnknown', () => {
    it('holds only for a marked error', () => {
        const error = new Error('boom');
        expect(isBroadcastOutcomeUnknown(error)).toBe(false);
        expect(isBroadcastOutcomeUnknown(markBroadcastOutcomeUnknown(error))).toBe(true);
        expect(isBroadcastOutcomeUnknown(undefined)).toBe(false);
    });
});
