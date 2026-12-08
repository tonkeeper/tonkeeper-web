import { useCallback, useMemo, useRef, useState } from 'react';

import {
    getPerpsCandles,
    PerpsChartCandle,
    PerpsChartTimeframe
} from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { usePerpsCandles } from './usePerpsCandles';

/** As on iOS: one older read brings this many bars. */
const OLDER_PAGE_SIZE = 200;

interface History {
    key: string;
    /** Every bar read so far, oldest first; the latest read replaces what it covers. */
    candles: PerpsChartCandle[];
    loading: boolean;
    /** The feed had nothing older than the oldest bar. */
    reachedStart: boolean;
}

const emptyHistory = (key: string): History => ({
    key,
    candles: [],
    loading: false,
    reachedStart: false
});

/** Both lists oldest first; a bar in `newer` wins over the same bar in `older`. */
const mergeCandles = (older: PerpsChartCandle[], newer: PerpsChartCandle[]) => {
    if (newer.length === 0) return older;
    const firstNewer = newer[0].openedAt;
    return [...older.filter(candle => candle.openedAt < firstNewer), ...newer];
};

/**
 * The latest candles of a market, as `usePerpsCandles` reads them, after the
 * older ones `loadOlder` has read so far. The latest read keeps refreshing;
 * the bars it no longer covers stay from earlier reads, so the history has
 * no gap. Switching market or timeframe starts over.
 */
export const usePerpsCandleHistory = (
    ticker: string | undefined,
    timeframe: PerpsChartTimeframe
) => {
    const latest = usePerpsCandles(ticker, timeframe);
    const key = `${ticker}|${timeframe}`;
    const [history, setHistory] = useState(() => emptyHistory(key));
    const current = history.key === key ? history : emptyHistory(key);
    if (history.key !== key) setHistory(current);

    const latestCandles = latest.data;
    const data = useMemo(
        () =>
            latestCandles === undefined || latestCandles === null
                ? latestCandles
                : mergeCandles(current.candles, latestCandles),
        [current.candles, latestCandles]
    );

    const stateRef = useRef({ key, current, data });
    stateRef.current = { key, current, data };

    const loadOlder = useCallback(async () => {
        const { key: readKey, current: state, data: shown } = stateRef.current;
        const oldest = shown?.[0];
        if (!ticker || !oldest || state.loading || state.reachedStart) return;
        const seed = shown;
        setHistory(previous =>
            previous.key === readKey ? { ...previous, loading: true } : previous
        );
        try {
            const page = await getPerpsCandles({
                ticker,
                timeframe,
                count: OLDER_PAGE_SIZE,
                endTs: oldest.openedAt
            });
            const older = (page?.candles ?? []).filter(candle => candle.openedAt < oldest.openedAt);
            setHistory(previous =>
                previous.key !== readKey
                    ? previous
                    : {
                          key: readKey,
                          candles: mergeCandles(older, mergeCandles(previous.candles, seed)),
                          loading: false,
                          reachedStart: older.length === 0
                      }
            );
        } catch {
            setHistory(previous =>
                previous.key === readKey ? { ...previous, loading: false } : previous
            );
        }
    }, [ticker, timeframe]);

    return { ...latest, data, loadOlder };
};
