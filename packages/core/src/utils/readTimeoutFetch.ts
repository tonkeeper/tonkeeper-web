import { TimeoutError } from './common';

export interface ReadTimeoutFetchOptions {
    timeoutMs: number;
    /** Tells the POST requests that only read data, and so are safe to cancel. */
    isReadPost?: (url: string) => boolean;
    onTimeout?: (url: string) => void;
}

const NULL_BODY_STATUSES = [204, 205, 304];

/**
 * `fetch` that rejects with {@link TimeoutError} when a read is not answered in
 * full within the limit. The body is read here because a connection can stall
 * after the headers have arrived.
 *
 * Only reads are limited, a GET or a POST that `isReadPost` accepts: cancelling
 * any other POST may drop the answer to a transaction the server has already
 * broadcast.
 */
export const createReadTimeoutFetch =
    ({ timeoutMs, isReadPost, onTimeout }: ReadTimeoutFetchOptions): typeof fetch =>
    async (input, init) => {
        const method = (init?.method ?? 'GET').toUpperCase();
        const isRead = method === 'GET' || (method === 'POST' && !!isReadPost?.(String(input)));
        if (!isRead) return fetch(input, init);

        const controller = new AbortController();
        const abort = () => controller.abort();
        const callerSignal = init?.signal;
        if (callerSignal?.aborted) abort();
        callerSignal?.addEventListener('abort', abort);

        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            abort();
        }, timeoutMs);

        try {
            const response = await fetch(input, { ...init, signal: controller.signal });
            const body = await response.arrayBuffer();
            return new Response(NULL_BODY_STATUSES.includes(response.status) ? null : body, {
                status: response.status,
                statusText: response.statusText,
                headers: response.headers
            });
        } catch (e) {
            if (!timedOut) throw e;
            onTimeout?.(String(input));
            throw new TimeoutError();
        } finally {
            clearTimeout(timer);
            callerSignal?.removeEventListener('abort', abort);
        }
    };
