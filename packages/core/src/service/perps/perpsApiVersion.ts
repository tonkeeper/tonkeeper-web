export const PERPS_API_VERSION = '1.0.1';

export const withPerpsApiVersion =
    (fetchImpl: typeof fetch): typeof fetch =>
    (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set('X-Api-Version', PERPS_API_VERSION);
        return fetchImpl(input, { ...init, headers });
    };
