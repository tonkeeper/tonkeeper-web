import {
    FC,
    memo,
    MouseEvent,
    useCallback,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState
} from 'react';
import {
    Area,
    Bar,
    CartesianGrid,
    ComposedChart,
    Customized,
    ReferenceDot,
    ReferenceLine,
    XAxis,
    YAxis
} from 'recharts';

import { PerpsChartCandle } from '@tonkeeper/core/dist/service/perps/perpsCandles';
import { formatPerpsAxisPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { PerpsChartType } from '../PerpsChartControls';
import {
    PERPS_MARKER_GAP,
    PERPS_MARKER_HEIGHT,
    groupOperations,
    markerKindOf,
    PerpsChartOperationMarkers,
    perpsMarkerAt,
    PlacedMarker
} from './PerpsChartOperationMarkers';
import { PerpsChartOperationTooltip } from './PerpsChartOperationTooltip';
import {
    PERPS_CHART_AXIS_WIDTH,
    PERPS_CHART_HEIGHT,
    PERPS_CHART_MONO,
    PERPS_CHART_TAG_HEIGHT as TAG_HEIGHT,
    PERPS_CHART_TIME_AXIS_HEIGHT as TIME_AXIS_HEIGHT
} from './perpsChartGeometry';
import {
    MARKER_COLOR,
    MARKER_LINE_OPACITY,
    MarkerTag,
    PerpsChartMarker,
    placeMarkerTags,
    PriceTag,
    TimeTag
} from './PerpsChartTags';
import { usePerpsChartGestures } from './usePerpsChartGestures';
import { PerpsChartOperation } from './usePerpsChartOperations';

export {
    PERPS_CHART_AXIS_WIDTH,
    PERPS_CHART_CANDLE_STEP,
    PERPS_CHART_HEIGHT
} from './perpsChartGeometry';
export type { PerpsChartMarker };

const VOLUME_HEIGHT = 30;
const TOP_INSET = 12;
const PRICE_TICK_GAP = 60;
const UP = 'var(--tk-accent-green)';
const DOWN = 'var(--tk-accent-red)';
const PRICE_AXIS_TEXT = {
    fontSize: 12,
    fontFamily: PERPS_CHART_MONO,
    fill: 'var(--tk-text-secondary)'
} as const;
const TIME_AXIS_TEXT = {
    fontSize: 12,
    fontFamily: PERPS_CHART_MONO,
    fill: 'var(--tk-text-tertiary)'
} as const;
/** What is left of the plot right of the crosshair while scrubbing. */
const SCRUB_FADE_OPACITY = 0.3;
const TOOLTIP_GAP = 12;
const TOOLTIP_INSET = 8;
/** How far over the finger's contact point a tooltip keeps. */
const FINGER_CLEARANCE = 40;

const trendOf = (candle: PerpsChartCandle) => (candle.close >= candle.open ? UP : DOWN);

/** The wick over the bar's whole low-to-high span, and the body between open and close. */
const Candle: FC<{
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    payload?: PerpsChartCandle;
}> = ({ x = 0, y = 0, width = 0, height = 0, payload }) => {
    if (!payload) return null;
    const { open, close, high, low } = payload;
    const range = high - low;
    const at = (price: number) => (range > 0 ? y + ((high - price) / range) * height : y);
    const bodyWidth = Math.max(2, Math.min(width - 4, 8));
    const center = x + width / 2;
    const top = at(Math.max(open, close));
    const color = trendOf(payload);
    return (
        <g>
            <rect x={center - 0.75} y={y} width={1.5} height={Math.max(height, 1)} fill={color} />
            <rect
                x={center - bodyWidth / 2}
                y={top}
                width={bodyWidth}
                height={Math.max(at(Math.min(open, close)) - top, 1.5)}
                rx={2}
                fill={color}
            />
        </g>
    );
};

/**
 * Dims what lies right of the crosshair, as the page shows through it.
 * Recharts clones it with the chart's own props, so its prop names must not
 * match any of those (`width`, `height`, …).
 */
const ScrubFade: FC<{ fadeFrom: number; fadeTo: number; fadeTop: number; fadeHeight: number }> = ({
    fadeFrom,
    fadeTo,
    fadeTop,
    fadeHeight
}) =>
    fadeTo > fadeFrom ? (
        <rect
            x={fadeFrom}
            y={fadeTop}
            width={fadeTo - fadeFrom}
            height={fadeHeight}
            fill="var(--tk-background-page)"
            opacity={1 - SCRUB_FADE_OPACITY}
        />
    ) : null;

/**
 * The plot of a market's candles: candles over volume bars, or the closes as
 * a line, with the price axis on the right, the latest price marked, and a
 * crosshair on the bar under the pointer (`usePerpsChartGestures` says when;
 * a drag moves the chart through `onPanBy`). The account's trades sit on their
 * bars as markers; the crosshair on such a bar shows them in a tooltip, and
 * a tap on a marker hands its trades to `onOperationsSelect`. Memoized, so
 * the callbacks must stay referentially stable.
 */
export const PerpsChartPlot = memo(function PerpsChartPlot({
    candles,
    chartType,
    width,
    height = PERPS_CHART_HEIGHT,
    timeAxis,
    formatTime,
    formatCrosshairTime,
    markers,
    operations,
    latest,
    windowEnd,
    onScrub,
    onOperationsSelect,
    onPanBy
}: {
    /** The bars on screen, oldest first, at least one. */
    candles: PerpsChartCandle[];
    chartType: PerpsChartType;
    width: number;
    height?: number;
    /** Time labels under the plot; a line always has them. */
    timeAxis?: boolean;
    formatTime: (timestamp: number) => string;
    /** Names the crosshair's bar in a tag on the time axis, when the axis is shown. */
    formatCrosshairTime?: (timestamp: number) => string;
    /** Price levels drawn across the plot, such as a position's entry. Keep the array stable. */
    markers?: readonly PerpsChartMarker[];
    /** The account's trades on this market. Keep the array stable. */
    operations?: readonly PerpsChartOperation[];
    /** The market's latest bar, whose price is marked; the last bar on screen when unset. */
    latest?: PerpsChartCandle;
    /** When the bar after the last one on screen opens; trades from then on are off screen. */
    windowEnd?: number;
    /** Moves the chart by whole bars, positive towards older ones. */
    onPanBy?: (bars: number) => void;
    /** Fired with the bar under the pointer; `null` on release. */
    onScrub?: (candle: PerpsChartCandle | null) => void;
    onOperationsSelect?: (operations: readonly PerpsChartOperation[]) => void;
}) {
    const gradientId = useId();
    const [active, setActive] = useState<{
        candle: PerpsChartCandle;
        index: number;
        /** Set while a finger scrubs: its height in the chart. */
        fingerY?: number;
    }>();
    const candlesRef = useRef(candles);
    candlesRef.current = candles;
    const onScrubRef = useRef(onScrub);
    onScrubRef.current = onScrub;
    const tooltipRef = useRef<HTMLDivElement>(null);
    const [tooltipSize, setTooltipSize] = useState({ width: 0, height: 0 });

    const indexAtRef = useRef<(x: number) => number | undefined>(() => undefined);

    const handleHover = useCallback((x: number | null, rawFingerY?: number) => {
        // In 8 px steps: the chart redraws only when the tooltip would move.
        const fingerY = rawFingerY === undefined ? undefined : Math.round(rawFingerY / 8) * 8;
        const index = x === null ? undefined : indexAtRef.current(x);
        const candle = index === undefined ? undefined : candlesRef.current[index];
        if (!candle || index === undefined) {
            setActive(undefined);
            onScrubRef.current?.(null);
            return;
        }
        setActive(current =>
            current?.candle === candle && current.index === index && current.fingerY === fingerY
                ? current
                : { candle, index, fingerY }
        );
        onScrubRef.current?.(candle);
    }, []);

    const isCandles = chartType === 'candles';
    const plotWidth = Math.max(0, width - PERPS_CHART_AXIS_WIDTH);
    const gaps = Math.max(1, isCandles ? candles.length : candles.length - 1);
    const gestures = usePerpsChartGestures({
        barWidth: Math.max(1, plotWidth / gaps),
        onHover: handleHover,
        onPanBy
    });

    const groups = useMemo(
        () => groupOperations(candles, operations ?? [], windowEnd),
        [candles, operations, windowEnd]
    );
    const activeGroup = active && groups.get(active.index);

    useLayoutEffect(() => {
        const box = tooltipRef.current;
        if (!box) return;
        const size = { width: box.offsetWidth, height: box.offsetHeight };
        setTooltipSize(current =>
            current.width === size.width && current.height === size.height ? current : size
        );
    }, [activeGroup]);

    const last = candles[candles.length - 1];
    const newest = latest ?? last;
    const lows = candles.map(candle => (isCandles ? candle.low : candle.close));
    const highs = candles.map(candle => (isCandles ? candle.high : candle.close));
    // The bars alone set the scale: a far level would flatten them to fit.
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const pad = (high - low || high * 0.01) * 0.08;
    const bottom = low - pad;
    const span = high + pad - bottom;
    const showTime = timeAxis || !isCandles;
    const plotHeight = height - TOP_INSET - (showTime ? TIME_AXIS_HEIGHT : 0);
    const top = bottom + span;
    // Recharts spreads candles over bands and a line's points from edge to edge.
    const xOf = (index: number) =>
        isCandles
            ? ((index + 0.5) * plotWidth) / candles.length
            : candles.length === 1
            ? plotWidth / 2
            : (index * plotWidth) / (candles.length - 1);
    indexAtRef.current = (x: number) => {
        if (x < 0 || x > plotWidth || candles.length === 0) return undefined;
        const index = isCandles
            ? Math.floor((x * candles.length) / plotWidth)
            : Math.round((x * (candles.length - 1)) / plotWidth);
        return Math.min(Math.max(index, 0), candles.length - 1);
    };
    const yOf = (price: number) =>
        Math.min(
            Math.max(TOP_INSET + ((top - price) / span) * plotHeight, TOP_INSET),
            TOP_INSET + plotHeight
        );

    const lineMarkers = (markers ?? []).filter(
        marker => marker.price >= bottom && marker.price <= top
    );
    const markerTags = placeMarkerTags(
        markers ?? [],
        price => ((top - price) / span) * plotHeight,
        plotHeight,
        isCandles ? VOLUME_HEIGHT + 2 : 0
    );
    // Evenly spaced inside the plot: Recharts' own ticks sit on the domain's edges.
    const tickCount = Math.max(4, Math.floor(plotHeight / PRICE_TICK_GAP));
    // A tick that a price tag would sit on is dropped: the tag says more.
    const taggedPrices = [newest.close, active?.candle.close];
    const priceTicks = Array.from(
        { length: tickCount },
        (_, index) => bottom + (span * (index + 0.5)) / tickCount
    ).filter(tick =>
        taggedPrices.every(
            price =>
                price === undefined || (Math.abs(tick - price) / span) * plotHeight >= TAG_HEIGHT
        )
    );
    const maxVolume = Math.max(0, ...candles.map(candle => candle.volume ?? 0));
    const lineColor = last.close >= candles[0].close ? UP : DOWN;
    const lastColor = isCandles ? trendOf(newest) : lineColor;

    const placedMarkers: PlacedMarker[] = [...groups.values()].map(group => {
        const candle = candles[group.index];
        const kind = markerKindOf(group.operations);
        const anchor = isCandles ? (kind === 'buy' ? candle.low : candle.high) : candle.close;
        const y = yOf(anchor);
        return {
            group,
            kind,
            x: xOf(group.index),
            y: kind === 'buy' ? y + PERPS_MARKER_GAP : y - PERPS_MARKER_GAP
        };
    });

    // Recharts keys its custom layers by their place among the chart's children,
    // which the crosshair shifts, so the markers layer is redrawn under a press.
    // Taps are hit-tested here instead of on the markers.
    const placedRef = useRef(placedMarkers);
    placedRef.current = placedMarkers;
    const handleClick = useCallback(
        (event: MouseEvent<HTMLDivElement>) => {
            if (!onOperationsSelect) return;
            const box = event.currentTarget.getBoundingClientRect();
            const marker = perpsMarkerAt(
                placedRef.current,
                event.clientX - box.left,
                event.clientY - box.top
            );
            if (marker) onOperationsSelect(marker.group.operations);
        },
        [onOperationsSelect]
    );

    // Under the crosshair's point when it fits, else over its markers, else beside
    // the crosshair; beside it too when centring it would run past the plot.
    const tooltipPlace = (() => {
        if (!active || !activeGroup) return undefined;
        const x = xOf(active.index);
        const y = yOf(active.candle.close);
        const { width: boxWidth, height: boxHeight } = tooltipSize;
        const beside =
            x > plotWidth / 2
                ? Math.max(TOOLTIP_INSET, x - TOOLTIP_INSET - boxWidth)
                : Math.min(x + TOOLTIP_INSET, plotWidth - TOOLTIP_INSET - boxWidth);
        if (active.fingerY !== undefined) {
            // A finger covers the chart under and around it: over it, else in the top
            // corner away from it.
            const overFinger = active.fingerY - FINGER_CLEARANCE - boxHeight;
            const centred = Math.min(
                Math.max(x - boxWidth / 2, TOOLTIP_INSET),
                plotWidth - TOOLTIP_INSET - boxWidth
            );
            return overFinger >= 0 ? { left: centred, top: overFinger } : { left: beside, top: 0 };
        }
        let left = x - boxWidth / 2;
        if (left < TOOLTIP_INSET || left + boxWidth > plotWidth - TOOLTIP_INSET) {
            left = beside;
        }
        const bottomEdge = TOP_INSET + plotHeight;
        const below = y + TOOLTIP_GAP;
        if (below + boxHeight <= bottomEdge) return { left, top: below };
        const above = y - PERPS_MARKER_GAP - PERPS_MARKER_HEIGHT - TOOLTIP_GAP / 2 - boxHeight;
        if (above >= 0) return { left, top: above };
        // Too tall for either side of the point: beside the crosshair, inside the plot.
        return {
            left: beside,
            top: Math.max(0, Math.min(y - boxHeight / 2, bottomEdge - boxHeight))
        };
    })();

    return (
        <div
            ref={gestures.ref}
            className="relative touch-pan-y select-none [-webkit-touch-callout:none]"
            {...gestures.handlers}
            onClick={handleClick}
        >
            <ComposedChart
                width={width}
                height={height}
                data={candles}
                margin={{ top: TOP_INSET, right: 0, bottom: 0, left: 0 }}
                barCategoryGap={0}
            >
                <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" style={{ stopColor: lineColor, stopOpacity: 0.24 }} />
                        <stop offset="100%" style={{ stopColor: lineColor, stopOpacity: 0 }} />
                    </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--tk-separator-common)" />
                <XAxis
                    dataKey="openedAt"
                    hide={!showTime}
                    height={TIME_AXIS_HEIGHT}
                    tickFormatter={formatTime}
                    tick={TIME_AXIS_TEXT}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={48}
                />
                <XAxis xAxisId="volume" dataKey="openedAt" hide />
                <YAxis
                    yAxisId="price"
                    orientation="right"
                    width={PERPS_CHART_AXIS_WIDTH}
                    domain={[bottom, bottom + span]}
                    ticks={priceTicks}
                    tickFormatter={formatPerpsAxisPrice}
                    tick={PRICE_AXIS_TEXT}
                    tickLine={false}
                    axisLine={false}
                    allowDataOverflow
                />
                <YAxis
                    yAxisId="volume"
                    hide
                    domain={[0, (maxVolume || 1) * (plotHeight / VOLUME_HEIGHT)]}
                />
                {isCandles && (
                    <Bar
                        xAxisId="volume"
                        yAxisId="volume"
                        dataKey="volume"
                        fill="var(--tk-background-content-tint)"
                        radius={2}
                        maxBarSize={8}
                        isAnimationActive={false}
                    />
                )}
                {isCandles ? (
                    <Bar
                        yAxisId="price"
                        dataKey={(candle: PerpsChartCandle) => [candle.low, candle.high]}
                        shape={<Candle />}
                        isAnimationActive={false}
                    />
                ) : (
                    <Area
                        yAxisId="price"
                        type="linear"
                        dataKey="close"
                        stroke={lineColor}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill={`url(#${gradientId})`}
                        isAnimationActive={false}
                        activeDot={false}
                    />
                )}
                <ReferenceLine
                    yAxisId="price"
                    y={newest.close}
                    stroke={lastColor}
                    strokeOpacity={0.48}
                    label={
                        <PriceTag
                            price={newest.close}
                            color={lastColor}
                            plate={lastColor}
                            plateOpacity={0.16}
                        />
                    }
                />
                {active && (
                    <Customized
                        component={
                            <ScrubFade
                                fadeFrom={xOf(active.index)}
                                fadeTo={plotWidth}
                                fadeTop={TOP_INSET}
                                fadeHeight={plotHeight}
                            />
                        }
                    />
                )}
                {lineMarkers.map(marker => (
                    <ReferenceLine
                        key={marker.tone}
                        yAxisId="price"
                        y={marker.price}
                        stroke={MARKER_COLOR[marker.tone]}
                        strokeOpacity={MARKER_LINE_OPACITY}
                    />
                ))}
                {markerTags.map(({ marker, y, pinned }) => (
                    <ReferenceLine
                        key={`${marker.tone}-tag`}
                        yAxisId="price"
                        y={top - (y / plotHeight) * span}
                        stroke="none"
                        label={<MarkerTag marker={marker} pinned={pinned} />}
                    />
                ))}
                {active && (
                    <>
                        <ReferenceLine
                            yAxisId="price"
                            x={active.candle.openedAt}
                            stroke="var(--tk-text-primary)"
                            strokeDasharray="3 3"
                            label={
                                showTime && formatCrosshairTime ? (
                                    <TimeTag text={formatCrosshairTime(active.candle.openedAt)} />
                                ) : undefined
                            }
                        />
                        <ReferenceLine
                            yAxisId="price"
                            y={active.candle.close}
                            stroke="var(--tk-text-primary)"
                            strokeDasharray="3 3"
                            label={
                                <PriceTag
                                    price={active.candle.close}
                                    color="var(--tk-icon-primary)"
                                    plate="var(--tk-icon-primary)"
                                    plateOpacity={0.16}
                                />
                            }
                        />
                        <ReferenceDot
                            yAxisId="price"
                            x={active.candle.openedAt}
                            y={active.candle.close}
                            r={4}
                            fill="var(--tk-text-primary)"
                            stroke="rgba(255, 255, 255, 0.16)"
                            strokeWidth={8}
                        />
                    </>
                )}
                {placedMarkers.length > 0 && (
                    <Customized
                        component={
                            <PerpsChartOperationMarkers
                                placed={placedMarkers}
                                selectable={onOperationsSelect !== undefined}
                            />
                        }
                    />
                )}
            </ComposedChart>
            {activeGroup && tooltipPlace && (
                <PerpsChartOperationTooltip
                    ref={tooltipRef}
                    operations={activeGroup.operations}
                    className="pointer-events-none absolute"
                    style={{
                        left: tooltipPlace.left,
                        top: tooltipPlace.top,
                        visibility: tooltipSize.width > 0 ? 'visible' : 'hidden'
                    }}
                />
            )}
        </div>
    );
});
