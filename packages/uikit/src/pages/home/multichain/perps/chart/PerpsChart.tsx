import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
    PERPS_CHART_TIMEFRAME_SPEC,
    PerpsChartCandle,
    PerpsChartTimeframe
} from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { useDateTimeFormat } from '../../../../../hooks/useDateTimeFormat';
import { useTranslation } from '../../../../../hooks/translation';
import IcRefresh16 from '../../../../../icons/components/IcRefresh16';
import { cn } from '../../../../../libs/css';
import { Button } from '../../../../../primitives';
import { usePerpsCandleHistory } from '../../../../../state/perps/usePerpsCandleHistory';
import { usePerpsChartTradeMarkers } from '../../../../../state/perps/usePerpsChartTradeMarkers';
import { ChartNoDataWave, MultichainAssetChartGhost } from '../../asset/MultichainAssetChartGhost';
import { PerpsChartType } from '../PerpsChartControls';
import { PerpsChartOperationsSheet } from './PerpsChartOperationsSheet';
import {
    PERPS_CHART_AXIS_WIDTH,
    PERPS_CHART_CANDLE_STEP,
    PERPS_CHART_HEIGHT,
    PerpsChartMarker,
    PerpsChartPlot
} from './PerpsChartPlot';
import {
    PerpsChartOperation,
    PerpsChartOperationsMarket,
    usePerpsChartOperations
} from './usePerpsChartOperations';

const DAY_MS = 86_400_000;
const OLDER_LOAD_THRESHOLD_BARS = 10;

/** The last bar follows the live price until the next read brings the bar itself. */
export const perpsCandlesWithLivePrice = (
    candles: PerpsChartCandle[],
    livePrice: number | undefined
) => {
    const last = candles[candles.length - 1];
    if (!last || livePrice === undefined || !(livePrice > 0)) return candles;
    return [
        ...candles.slice(0, -1),
        {
            ...last,
            close: livePrice,
            high: Math.max(last.high, livePrice),
            low: Math.min(last.low, livePrice)
        }
    ];
};

export interface PerpsChartScrub {
    candle: PerpsChartCandle;
    /** The close of the first bar on screen. */
    firstClose: number;
}

/**
 * A market's price chart: the latest candles that fit the width, as candles
 * or as a line, with its loading, failed and no-data states. With
 * `operationsOf`, the account's trades
 * on the market sit on the chart as markers, and a tap on one opens them in
 * a sheet.
 */
export const PerpsChart: FC<{
    /** `BTC/USD`; unset while the market loads. */
    ticker: string | undefined;
    timeframe: PerpsChartTimeframe;
    chartType: PerpsChartType;
    /** The live mark price, as a decimal string. */
    livePrice?: string;
    /** Takes the height of its container, with the time axis under both chart types. */
    fill?: boolean;
    /** Price levels drawn across the plot. Keep the array stable. */
    markers?: readonly PerpsChartMarker[];
    /** The market whose trades of the account the chart marks, unless chart settings turn them off. */
    operationsOf?: PerpsChartOperationsMarket;
    /** Fired with the bar under the pointer; `null` on release. Keep it stable. */
    onScrub?: (scrub: PerpsChartScrub | null) => void;
}> = ({ ticker, timeframe, chartType, livePrice, fill, markers, operationsOf, onScrub }) => {
    const { t } = useTranslation();
    const formatDate = useDateTimeFormat();
    const { data, isFetching, isError, refetch, loadOlder } = usePerpsCandleHistory(
        ticker,
        timeframe
    );
    const frameRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const [frameHeight, setFrameHeight] = useState(0);

    useEffect(() => {
        const frame = frameRef.current;
        if (!frame) return;
        const measure = () => {
            const box = frame.getBoundingClientRect();
            setWidth(box.width);
            setFrameHeight(box.height);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(frame);
        return () => observer.disconnect();
    }, []);

    const live = livePrice === undefined ? undefined : Number(livePrice);
    const all = useMemo(() => perpsCandlesWithLivePrice(data ?? [], live), [data, live]);
    const fitting = Math.max(
        1,
        Math.floor((width - PERPS_CHART_AXIS_WIDTH) / PERPS_CHART_CANDLE_STEP)
    );

    // How many bars the chart is moved back from the latest; 0 follows the live end.
    const [view, setView] = useState({ key: '', offset: 0, newestAt: 0 });
    const viewKey = `${ticker}|${timeframe}`;
    const newestAt = all[all.length - 1]?.openedAt ?? 0;
    let offset = view.key === viewKey ? view.offset : 0;
    // A new bar at the live end keeps a moved-back chart where it is.
    if (view.key === viewKey && offset > 0 && newestAt > view.newestAt) {
        offset += all.filter(candle => candle.openedAt > view.newestAt).length;
    }
    offset = Math.min(offset, Math.max(0, all.length - fitting));
    if (view.key !== viewKey || view.offset !== offset || view.newestAt !== newestAt) {
        setView({ key: viewKey, offset, newestAt });
    }

    const end = all.length - offset;
    const start = Math.max(0, end - fitting);
    const candles = useMemo(() => all.slice(start, end), [all, start, end]);
    const windowEnd = all[end]?.openedAt;
    const newest = all[all.length - 1];

    const maxOffsetRef = useRef(0);
    maxOffsetRef.current = Math.max(0, all.length - fitting);
    const handlePanBy = useCallback(
        (bars: number) =>
            setView(current => ({
                ...current,
                offset: Math.min(Math.max(current.offset + bars, 0), maxOffsetRef.current)
            })),
        []
    );

    // As iOS: ten bars from the oldest one read, the next older page is asked for.
    useEffect(() => {
        if (all.length > 0 && start < OLDER_LOAD_THRESHOLD_BARS) loadOlder();
    }, [all.length, start, loadOlder]);

    const { data: tradeMarkers = true } = usePerpsChartTradeMarkers();
    const operations = usePerpsChartOperations(
        tradeMarkers ? operationsOf : undefined,
        candles[0]?.openedAt
    );
    const [selected, setSelected] = useState<readonly PerpsChartOperation[]>();

    const firstClose = candles[0]?.close;
    const firstCloseRef = useRef(firstClose);
    firstCloseRef.current = firstClose;
    const onScrubRef = useRef(onScrub);
    onScrubRef.current = onScrub;

    const handleScrub = useCallback((candle: PerpsChartCandle | null) => {
        const first = firstCloseRef.current;
        onScrubRef.current?.(candle && first !== undefined ? { candle, firstClose: first } : null);
    }, []);

    // A crosshair must not outlive the bars it was read from.
    useEffect(() => () => onScrubRef.current?.(null), [ticker, timeframe, chartType]);

    const intraday = PERPS_CHART_TIMEFRAME_SPEC[timeframe].stepMs < DAY_MS;
    const formatTime = useCallback(
        (timestamp: number) =>
            formatDate(
                timestamp,
                intraday
                    ? { hour: '2-digit', minute: '2-digit' }
                    : { day: 'numeric', month: 'short' }
            ),
        // `formatDate` is rebuilt every render; the language it reads is what matters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [intraday, t]
    );

    const formatCrosshairTime = useCallback(
        (timestamp: number) =>
            formatDate(timestamp, {
                day: 'numeric',
                month: 'short',
                ...(intraday ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' })
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [intraday, t]
    );

    const state = (() => {
        // Checked before the data, so a failed re-read never leaves a stale chart looking current.
        if (isError && !isFetching) {
            return (
                <div className="flex h-full flex-col items-center justify-center gap-4 px-8">
                    <ChartNoDataWave className="h-4 w-[119px] text-textTertiary" />
                    <span className="text-body1 text-textSecondary">{t('perps_chart_failed')}</span>
                    <Button
                        variant="secondary"
                        size="small"
                        leftIcon={<IcRefresh16 className="size-4" />}
                        onClick={() => refetch()}
                    >
                        {t('retry')}
                    </Button>
                </div>
            );
        }
        if (candles.length > 0 && !isError) return undefined;
        if (data === undefined || isFetching) {
            return (
                <div className="flex h-full items-end">
                    <MultichainAssetChartGhost className="h-[165px] w-full" />
                </div>
            );
        }
        return (
            <div className="flex h-full flex-col items-center justify-center gap-7 px-8">
                <ChartNoDataWave className="h-4 w-[119px] text-textTertiary" />
                <span className="text-body1 text-textSecondary">{t('perps_chart_empty')}</span>
            </div>
        );
    })();

    return (
        <section
            ref={frameRef}
            className={cn('w-full overflow-hidden', fill ? 'h-full min-h-0' : 'shrink-0')}
            style={fill ? undefined : { height: PERPS_CHART_HEIGHT }}
        >
            {state ??
                (width > 0 && (!fill || frameHeight > 0) && (
                    <PerpsChartPlot
                        candles={candles}
                        chartType={chartType}
                        width={width}
                        height={fill ? frameHeight : undefined}
                        timeAxis={fill}
                        formatTime={formatTime}
                        formatCrosshairTime={formatCrosshairTime}
                        markers={markers}
                        operations={operations}
                        latest={newest}
                        windowEnd={windowEnd}
                        onScrub={handleScrub}
                        onOperationsSelect={setSelected}
                        onPanBy={handlePanBy}
                    />
                ))}
            {selected && (
                <PerpsChartOperationsSheet
                    operations={selected}
                    onClose={() => setSelected(undefined)}
                />
            )}
        </section>
    );
};
