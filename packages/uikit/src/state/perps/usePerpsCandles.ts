import { useQuery } from '@tanstack/react-query';

import {
    PERPS_CHART_TIMEFRAME_SPEC,
    PerpsChartCandle,
    PerpsChartTimeframe,
    getPerpsCandles
} from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { QueryKey } from '../../libs/queryKey';

const CANDLES_PER_READ = 120;
const SHORTEST_REFRESH_MS = 15_000;
const LONGEST_REFRESH_MS = 60_000;

/**
 * The latest candles of a market, oldest first, re-read about once a bar.
 * `null` when the backend has no candles for the market or the timeframe.
 */
export const usePerpsCandles = (ticker: string | undefined, timeframe: PerpsChartTimeframe) =>
    useQuery<PerpsChartCandle[] | null, Error>(
        [QueryKey.perpsCandles, ticker, timeframe],
        async () => {
            const page = await getPerpsCandles({
                ticker: ticker!,
                timeframe,
                count: CANDLES_PER_READ
            });
            return page?.candles ?? null;
        },
        {
            enabled: ticker !== undefined,
            refetchInterval: Math.min(
                Math.max(PERPS_CHART_TIMEFRAME_SPEC[timeframe].stepMs, SHORTEST_REFRESH_MS),
                LONGEST_REFRESH_MS
            ),
            refetchOnWindowFocus: false
        }
    );
