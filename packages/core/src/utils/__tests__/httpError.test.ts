/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { HttpBodyError, readHttpErrorBody, safeHttpReason, withHttpErrorBody } from '../httpError';

const failure = (status: number, body: string) => ({
    message: 'Response returned an error code',
    response: new Response(body, { status })
});

describe('httpError', () => {
    it('reads the server text, key and status', async () => {
        const body = await readHttpErrorBody(
            failure(400, '{"error":"pending","error-key":"err-gasless-pending-messages"}')
        );
        expect(body).toMatchObject({
            status: 400,
            message: 'pending',
            errorKey: 'err-gasless-pending-messages'
        });
    });

    it('keeps the status when the body is not JSON', async () => {
        const body = await readHttpErrorBody(failure(502, '<html>bad gateway</html>'));
        expect(body?.status).toBe(502);
        expect(body?.message).toBeUndefined();
    });

    it('reads a body once for repeated calls', async () => {
        const error = failure(400, '{"error":"x"}');
        await readHttpErrorBody(error);
        expect((await readHttpErrorBody(error))?.message).toBe('x');
    });

    it('rethrows an error with the body text and status', async () => {
        const wrapped = await withHttpErrorBody(failure(500, '{"error":"server boom"}'));
        expect(wrapped).toBeInstanceOf(HttpBodyError);
        expect((wrapped as HttpBodyError).message).toBe('server boom');
        expect((wrapped as HttpBodyError).status).toBe(500);
    });

    it('passes errors without a response through', async () => {
        const error = new Error('offline');
        expect(await withHttpErrorBody(error)).toBe(error);
    });

    it('shows the server text for a refused request', () => {
        expect(safeHttpReason({ status: 400, serverMessage: 'pending' })).toBe('pending');
    });

    it('hides the server text for a 5xx answer', () => {
        expect(safeHttpReason({ status: 500, serverMessage: 'boom' })).toBeUndefined();
    });

    it('hides an empty or blank server text', () => {
        expect(safeHttpReason({ status: 400 })).toBeUndefined();
        expect(safeHttpReason({ status: 400, serverMessage: '   ' })).toBeUndefined();
    });

    it('cuts a long server text to 160 characters', () => {
        expect(safeHttpReason({ status: 400, serverMessage: 'a'.repeat(300) })).toHaveLength(160);
    });

    it('leaves serverMessage unset for a non-JSON body', async () => {
        const wrapped = (await withHttpErrorBody(failure(400, 'not json'))) as HttpBodyError;
        expect(wrapped.serverMessage).toBeUndefined();
        expect(wrapped.status).toBe(400);
        expect(safeHttpReason(wrapped)).toBeUndefined();
    });
});
