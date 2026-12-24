import { getAppVersion } from '../../utils/appVersion';

const DEPOSIT_QUOTE_PATH = '/funding/quote';

/**
 * Names the app version in a deposit quote's URL. The service opens an account
 * from USD₮ on TON only for versions it admits, and reads them from
 * `User-Agent`, which a browser fetch cannot set. The version must equal the
 * `client_version` the device registers with: that one decides whether the
 * asset is listed as a deposit source.
 */
export const withPerpsQuoteClientParams = (url: string): string => {
    const build = getAppVersion();
    const parsed = new URL(url);
    if (!build || !parsed.pathname.endsWith(DEPOSIT_QUOTE_PATH)) return url;
    parsed.searchParams.set('platform', 'web');
    parsed.searchParams.set('build', build);
    return parsed.toString();
};
