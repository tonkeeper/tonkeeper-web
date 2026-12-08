import { useEffect, useState } from 'react';
import { perpsMarkPricesFeed } from '@tonkeeper/core/dist/service/perps/perpsMarkPrices';

const pick = (tickers: string[], notBeforeMs: number): Record<string, string> => {
    const feed = perpsMarkPricesFeed();
    return Object.fromEntries(
        tickers.flatMap(ticker => {
            const price = feed.priceSince(ticker, notBeforeMs);
            return price === undefined ? [] : [[ticker, price]];
        })
    );
};

const sameValues = (a: Record<string, string>, b: Record<string, string>) => {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

/**
 * Live mark prices of `tickers` (`BTC/USD`), as decimal strings. A list
 * calls it once for all its rows: every caller shares one socket and one
 * subscription. A ticker is missing until its first price arrives, and
 * while its last price is older than `notBeforeMs`: a REST mark read after
 * that price replaces it.
 */
export const usePerpsMarkPrices = (tickers: string[], notBeforeMs = 0): Record<string, string> => {
    const key = [...new Set(tickers)].sort().join('\n');
    const [prices, setPrices] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!key) {
            setPrices({});
            return;
        }
        const list = key.split('\n');
        const update = () =>
            setPrices(current => {
                const next = pick(list, notBeforeMs);
                return sameValues(current, next) ? current : next;
            });
        update();
        return perpsMarkPricesFeed().watch(list, update);
    }, [key, notBeforeMs]);

    return prices;
};
