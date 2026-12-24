/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isTonApiReadPost } from '../../entries/network';
import { TimeoutError } from '../common';
import { createReadTimeoutFetch } from '../readTimeoutFetch';

const stalledFetch = () =>
    vi.fn(
        (_: unknown, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
            })
    );

describe('createReadTimeoutFetch', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('rejects a stalled GET with TimeoutError and reports it', async () => {
        vi.stubGlobal('fetch', stalledFetch());
        const onTimeout = vi.fn();
        const result = createReadTimeoutFetch({ timeoutMs: 1000, onTimeout })('https://a.test/x', {
            method: 'GET'
        }).catch(e => e);

        await vi.advanceTimersByTimeAsync(1000);

        expect(await result).toBeInstanceOf(TimeoutError);
        expect(onTimeout).toHaveBeenCalledWith('https://a.test/x');
    });

    it('passes a POST through without a limit', async () => {
        const fetchMock = stalledFetch();
        vi.stubGlobal('fetch', fetchMock);
        const init = { method: 'POST' };
        void createReadTimeoutFetch({ timeoutMs: 1000 })('https://a.test/x', init);

        expect(fetchMock).toHaveBeenCalledWith('https://a.test/x', init);
    });

    it('limits a POST that only reads', async () => {
        vi.stubGlobal('fetch', stalledFetch());
        const result = createReadTimeoutFetch({ timeoutMs: 1000, isReadPost: isTonApiReadPost })(
            'https://a.test/v2/jettons/_bulk?x=1',
            { method: 'POST' }
        ).catch(e => e);

        await vi.advanceTimersByTimeAsync(1000);

        expect(await result).toBeInstanceOf(TimeoutError);
    });

    it('does not treat tonapi broadcasts as reads', () => {
        const isRead = (path: string) => isTonApiReadPost(`https://a.test/v2/${path}`);

        expect(isRead('wallet/emulate')).toBe(true);
        expect(isRead('blockchain/message')).toBe(false);
        expect(isRead('gasless/send')).toBe(false);
        expect(isRead('liteserver/send_message')).toBe(false);
    });

    it('keeps the status and body of an answered GET', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('{"error":"no"}', { status: 404 }))
        );
        const response = await createReadTimeoutFetch({ timeoutMs: 1000 })('https://a.test/x');

        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: 'no' });
    });

    it('does not report a cancellation by the caller as a timeout', async () => {
        vi.stubGlobal('fetch', stalledFetch());
        const onTimeout = vi.fn();
        const caller = new AbortController();
        const result = createReadTimeoutFetch({ timeoutMs: 1000, onTimeout })('https://a.test/x', {
            signal: caller.signal
        }).catch(e => e);

        caller.abort();

        expect(await result).not.toBeInstanceOf(TimeoutError);
        expect(onTimeout).not.toHaveBeenCalled();
    });
});
