export const isRateLimitError = (e: unknown): boolean =>
    (e as { response?: { status?: number } } | null)?.response?.status === 429;

/**
 * An answer that says nothing about the contract itself: a rate limit, a gateway failure
 * or a request that never got a response.
 */
export const isTransientApiError = (e: unknown): boolean => {
    if (isRateLimitError(e)) {
        return true;
    }
    if ((e as { name?: string } | null)?.name === 'FetchError') {
        return true;
    }
    const status = (e as { response?: { status?: number } } | null)?.response?.status;
    return status !== undefined && status >= 502 && status <= 504;
};
