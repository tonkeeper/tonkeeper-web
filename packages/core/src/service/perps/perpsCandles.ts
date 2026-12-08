import { createMultichainAuthorizedFetch } from '../chainkit/multichainApiAuth';
import { multichainServicesOrigin } from '../multichainEndpoints';

/** In the order the chart's timeframe row shows them. */
export const PERPS_CHART_TIMEFRAMES = ['m1', 'm5', 'm15', 'h1', 'h4', 'h12', 'd1'] as const;

export type PerpsChartTimeframe = (typeof PERPS_CHART_TIMEFRAMES)[number];

const HOUR_MS = 3_600_000;

/** The backend has no 12h bucket: `h12` reads the 4h feed and joins three bars. */
export const PERPS_CHART_TIMEFRAME_SPEC: Record<
    PerpsChartTimeframe,
    { label: string; resolution: string; stepMs: number }
> = {
    m1: { label: '1M', resolution: '1m', stepMs: 60_000 },
    m5: { label: '5M', resolution: '5m', stepMs: 300_000 },
    m15: { label: '15M', resolution: '15m', stepMs: 900_000 },
    h1: { label: '1H', resolution: '1h', stepMs: HOUR_MS },
    h4: { label: '4H', resolution: '4h', stepMs: 4 * HOUR_MS },
    h12: { label: '12H', resolution: '4h', stepMs: 4 * HOUR_MS },
    d1: { label: '1D', resolution: '1d', stepMs: 24 * HOUR_MS }
};

const HALF_DAY_MS = 12 * HOUR_MS;

/** One bar. `volume` is in USD; the wire's base volume times the close. */
export interface PerpsChartCandle {
    openedAt: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
}

interface WireCandle {
    o?: string;
    h?: string;
    l?: string;
    c?: string;
    v?: string;
    empty?: boolean;
}

interface WireCandles {
    ticker: string;
    resolution: string;
    /** The first bar's time; bar `i` opens at `start_ts + i * step`. */
    start_ts: number;
    candles: WireCandle[];
}

/** The feed of a market's traded volume, beside its price feed. */
export const perpsVolumeTicker = (ticker: string) => `${ticker}/PERP_TRADE`;

const MAX_TIMESTAMP_MS = 4_102_444_800_000;

const positive = (raw: string | undefined): number | undefined => {
    const value = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : undefined;
};

const wireTimestamps = (feed: WireCandles, stepMs: number) =>
    feed.candles.map((_, index) => {
        const timestamp = feed.start_ts + index * stepMs;
        return timestamp >= 1 && timestamp <= MAX_TIMESTAMP_MS ? timestamp : undefined;
    });

const toCandles = (
    prices: WireCandles,
    volumes: WireCandles | undefined,
    stepMs: number
): PerpsChartCandle[] => {
    const baseVolumes = new Map<number, number>();
    if (volumes) {
        wireTimestamps(volumes, stepMs).forEach((timestamp, index) => {
            const volume = volumes.candles[index];
            const value = positive(volume.v);
            if (timestamp !== undefined && !volume.empty && value !== undefined) {
                baseVolumes.set(timestamp, value);
            }
        });
    }
    return wireTimestamps(prices, stepMs).flatMap((openedAt, index) => {
        const candle = prices.candles[index];
        const open = positive(candle.o);
        const high = positive(candle.h);
        const low = positive(candle.l);
        const close = positive(candle.c);
        if (
            openedAt === undefined ||
            candle.empty ||
            open === undefined ||
            high === undefined ||
            low === undefined ||
            close === undefined ||
            high < low
        ) {
            return [];
        }
        const baseVolume = baseVolumes.get(openedAt);
        return [
            {
                openedAt,
                open,
                high,
                low,
                close,
                volume: baseVolume === undefined ? undefined : baseVolume * close
            }
        ];
    });
};

/**
 * Joins 4h bars into 12h buckets aligned to UTC midnight and noon. The
 * oldest bucket is dropped when the feed didn't have all three of its bars,
 * since it would show a partial range as a full one.
 */
const toHalfDayCandles = (
    candles: PerpsChartCandle[],
    knownTimestamps: Set<number>
): PerpsChartCandle[] => {
    const buckets: PerpsChartCandle[] = [];
    for (const candle of candles) {
        const openedAt = Math.floor(candle.openedAt / HALF_DAY_MS) * HALF_DAY_MS;
        const last = buckets[buckets.length - 1];
        if (last?.openedAt === openedAt) {
            buckets[buckets.length - 1] = {
                openedAt,
                open: last.open,
                high: Math.max(last.high, candle.high),
                low: Math.min(last.low, candle.low),
                close: candle.close,
                volume:
                    last.volume === undefined && candle.volume === undefined
                        ? undefined
                        : (last.volume ?? 0) + (candle.volume ?? 0)
            };
        } else {
            buckets.push({ ...candle, openedAt });
        }
    }
    const step = PERPS_CHART_TIMEFRAME_SPEC.h4.stepMs;
    const first = buckets[0];
    const firstIsComplete =
        first !== undefined && [0, 1, 2].every(i => knownTimestamps.has(first.openedAt + i * step));
    return buckets.length > 1 && !firstIsComplete ? buckets.slice(1) : buckets;
};

export interface PerpsCandlesPage {
    /** Oldest first. */
    candles: PerpsChartCandle[];
    /** The `endTs` that reads the page before this one; `undefined` when the feed is empty. */
    olderEndTs?: number;
}

/**
 * Reads up to `count` bars of a market's candles, ending at `endTs` or now.
 * Resolves to `undefined` when kandelabr refuses the ticker or resolution,
 * so the chart can fall back to the live feed alone.
 */
export const getPerpsCandles = async (args: {
    /** `BTC/USD`, see `perpsMarketTicker`. */
    ticker: string;
    timeframe: PerpsChartTimeframe;
    count: number;
    endTs?: number;
    fetchImpl?: typeof fetch;
}): Promise<PerpsCandlesPage | undefined> => {
    const { resolution, stepMs } = PERPS_CHART_TIMEFRAME_SPEC[args.timeframe];
    const limit = args.timeframe === 'h12' ? args.count * 3 : args.count;
    const volumeTicker = perpsVolumeTicker(args.ticker);

    const response = await createMultichainAuthorizedFetch(undefined, args.fetchImpl)(
        `${multichainServicesOrigin()}/kandelabr/public-api/v1/candles/batch`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                requests: [args.ticker, volumeTicker].map(ticker => ({
                    ticker,
                    resolution,
                    limit,
                    end_ts: args.endTs
                }))
            })
        }
    );
    if (response.status === 400) {
        return undefined;
    }
    if (!response.ok) {
        throw new Error(`kandelabr candles: ${response.status}`);
    }
    const { responses } = (await response.json()) as { responses: WireCandles[] };
    const [prices, volumes] = responses;
    if (!prices) {
        throw new Error('kandelabr candles: empty batch');
    }
    const matchingVolumes =
        volumes &&
        volumes.ticker.toLowerCase() === volumeTicker.toLowerCase() &&
        volumes.resolution === resolution
            ? volumes
            : undefined;

    const timestamps = wireTimestamps(prices, stepMs).filter((t): t is number => t !== undefined);
    const candles = toCandles(prices, matchingVolumes, stepMs);
    return {
        candles:
            args.timeframe === 'h12' ? toHalfDayCandles(candles, new Set(timestamps)) : candles,
        olderEndTs: timestamps.length ? Math.min(...timestamps) : undefined
    };
};
