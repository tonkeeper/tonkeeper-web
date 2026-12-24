import { Configuration as ConfigurationV2, FetchError, ResponseError } from '../tonApiV2';
import { OpenAPI as TonConsoleApi } from '../pro';
import { TonendpointConfig } from '../tonkeeperApi/tonendpoint';
import { getAppVersionHeaders } from '../utils/appVersion';
import { createReadTimeoutFetch } from '../utils/readTimeoutFetch';
import { removeLastSlash } from '../utils/url';
import { subject } from './atom';

export enum Network {
    MAINNET = -239,
    TESTNET = -3
}

export const defaultNetwork = Network.MAINNET;

export const switchNetwork = (current: Network): Network => {
    return current === Network.MAINNET ? Network.TESTNET : Network.MAINNET;
};

export const TONAPI_READ_TIMEOUT_MS = 20_000;

/** Emits the url of every tonapi read that ran out of time. */
export const tonApiReadTimeouts = subject<string>();

/** Bulk lookups and emulation take their arguments in a POST body. */
export const isTonApiReadPost = (url: string) => /\/(_bulk|emulate)$/.test(url.split('?')[0]);

/**
 * True when tonapi gave no verdict on the request (no connection, a timeout, a
 * rate limit, a server fault), as opposed to rejecting it.
 */
export const isTonApiUnavailable = (e: unknown): boolean =>
    e instanceof FetchError ||
    (e instanceof ResponseError && (e.response.status === 429 || e.response.status >= 500));

const tonApiFetch = createReadTimeoutFetch({
    timeoutMs: TONAPI_READ_TIMEOUT_MS,
    isReadPost: isTonApiReadPost,
    onTimeout: url => tonApiReadTimeouts.next(url)
});

export const getTonClientV2 = (config: TonendpointConfig) => {
    const headers: Record<string, string> = {};
    if (config.tonApiV2Key) {
        headers.Authorization = `Bearer ${config.tonApiV2Key}`;
    }
    return new ConfigurationV2({
        basePath: removeLastSlash(config.tonapiV2Endpoint),
        headers,
        fetchApi: tonApiFetch
    });
};

export const setProApiUrl = (url: string) => {
    TonConsoleApi.BASE = removeLastSlash(url);
    TonConsoleApi.WITH_CREDENTIALS = false;
    TonConsoleApi.CREDENTIALS = 'omit';
    // Resolved per request so it always reflects the current app version/platform.
    TonConsoleApi.HEADERS = () => Promise.resolve(getAppVersionHeaders());
};

export const getApiConfig = (config: TonendpointConfig) => {
    return {
        tonApiV2: getTonClientV2(config)
    };
};
