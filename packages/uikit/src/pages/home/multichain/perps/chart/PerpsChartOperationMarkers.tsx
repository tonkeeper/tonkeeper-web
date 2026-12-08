import { FC } from 'react';

import { PerpsChartCandle } from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { PerpsChartOperation } from './usePerpsChartOperations';

const BODY = 14;
const WIDE_BODY = 20;
/** From the point to the marker's tail. */
export const PERPS_MARKER_GAP = 3;
/** The marker's height with its tail. */
export const PERPS_MARKER_HEIGHT = 17;
const TAP_AREA = 44;

/** A plate with its tail under it, pointing down to the point. `width` is the plate's. */
const tailDownPath = (width: number) => {
    const c = width / 2;
    const r = width - 4;
    return [
        `M${r} 0`,
        `C${width - 1.7909} 0 ${width} 1.79086 ${width} 4`,
        'V10',
        `C${width} 12.2091 ${width - 1.7909} 14 ${r} 14`,
        `H${c + 2.625}`,
        `L${c + 0.63965} 16.6465`,
        `C${c + 0.31965} 17.0731 ${c - 0.31965} 17.0731 ${c - 0.63965} 16.6465`,
        `L${c - 2.625} 14`,
        'H4',
        'C1.79086 14 0 12.2091 0 10',
        'V4',
        'C0 1.79086 1.79086 0 4 0',
        'Z'
    ].join(' ');
};

/** A plate with its tail over it, pointing up to the point. */
const TAIL_UP_PATH =
    'M6.36035 0.32 C6.68035 -0.10667 7.31965 -0.10667 7.63965 0.32 L9.4 2.66651 C9.5416 2.85535 9.7639 2.96649 10 2.96649 C12.2091 2.96649 14 4.75735 14 6.96649 V12.9665 C14 15.1756 12.2091 16.9665 10 16.9665 H4 C1.79091 16.9665 0 15.1756 0 12.9665 V6.96649 C0 4.75735 1.79086 2.96649 4 2.96649 C4.23607 2.96649 4.45837 2.85535 4.60004 2.66651 L6.36035 0.32 Z';

export type PerpsChartMarkerKind = 'buy' | 'sell' | 'several';

/**
 * An operation marker on the chart: a green `B` under its point with the
 * tail up, a red `S` over it with the tail down, or the count of several
 * operations on one plate over it. `x` is the point's; `y` is the tail's tip.
 * The plot takes taps itself (`perpsMarkerAt`); the marker only draws.
 */
export const PerpsChartOperationMarker: FC<{
    kind: PerpsChartMarkerKind;
    count: number;
    x: number;
    y: number;
    label: string;
    selectable?: boolean;
}> = ({ kind, count, x, y, label, selectable }) => {
    const above = kind !== 'buy';
    const width = kind === 'several' && count > 9 ? WIDE_BODY : BODY;
    const top = above ? y - PERPS_MARKER_HEIGHT : y;
    const bodyTop = above ? 0 : 2.97;
    const fill =
        kind === 'buy'
            ? 'var(--tk-accent-green)'
            : kind === 'sell'
            ? 'var(--tk-accent-red)'
            : 'var(--tk-text-primary)';
    return (
        <g
            transform={`translate(${x - width / 2} ${top})`}
            role="img"
            aria-label={label}
            className={selectable ? 'cursor-pointer' : undefined}
        >
            <rect
                x={width / 2 - TAP_AREA / 2}
                y={bodyTop + BODY / 2 - TAP_AREA / 2}
                width={TAP_AREA}
                height={TAP_AREA}
                fill="transparent"
            />
            <path
                d={above ? tailDownPath(width) : TAIL_UP_PATH}
                fill={fill}
                stroke="var(--tk-background-page)"
                strokeWidth={3}
                paintOrder="stroke"
            />
            <text
                x={width / 2}
                y={bodyTop + BODY / 2 + 3.25}
                textAnchor="middle"
                fontSize={9}
                fontWeight={500}
                fill={kind === 'several' ? 'var(--tk-background-page)' : 'var(--tk-constant-white)'}
            >
                {kind === 'several' ? count : kind === 'buy' ? 'B' : 'S'}
            </text>
        </g>
    );
};

/** The trades of one bar; the bar's index keys it. */
export interface PerpsChartOperationGroup {
    index: number;
    operations: PerpsChartOperation[];
}

/**
 * The trades placed on the bars they fall in, oldest first in each bar. A
 * trade before the first bar on screen or from `windowEnd` on has no bar
 * and is left out.
 */
export const groupOperations = (
    candles: readonly PerpsChartCandle[],
    operations: readonly PerpsChartOperation[],
    windowEnd = Infinity
): Map<number, PerpsChartOperationGroup> => {
    const groups = new Map<number, PerpsChartOperationGroup>();
    if (candles.length === 0) return groups;
    const sorted = [...operations].sort((a, b) => a.timestamp - b.timestamp);
    for (const operation of sorted) {
        if (operation.timestamp < candles[0].openedAt || operation.timestamp >= windowEnd) {
            continue;
        }
        let low = 0;
        let high = candles.length - 1;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (candles[middle].openedAt <= operation.timestamp) low = middle;
            else high = middle - 1;
        }
        const group = groups.get(low) ?? { index: low, operations: [] };
        group.operations.push(operation);
        groups.set(low, group);
    }
    return groups;
};

export const markerKindOf = (operations: readonly PerpsChartOperation[]): PerpsChartMarkerKind =>
    operations.length > 1 ? 'several' : operations[0].buy ? 'buy' : 'sell';

export interface PlacedMarker {
    group: PerpsChartOperationGroup;
    kind: PerpsChartMarkerKind;
    x: number;
    /** The tail's tip. */
    y: number;
}

/** The middle of a marker's plate, which its tap area is centred on. */
const plateCenterY = (marker: PlacedMarker) =>
    marker.kind === 'buy' ? marker.y + 2.97 + BODY / 2 : marker.y - PERPS_MARKER_HEIGHT + BODY / 2;

/** The marker whose 44 by 44 tap area holds the point, the nearest of several. */
export const perpsMarkerAt = (
    markers: readonly PlacedMarker[],
    x: number,
    y: number
): PlacedMarker | undefined =>
    markers
        .filter(
            marker =>
                Math.abs(marker.x - x) <= TAP_AREA / 2 &&
                Math.abs(plateCenterY(marker) - y) <= TAP_AREA / 2
        )
        .sort(
            (a, b) =>
                Math.hypot(a.x - x, plateCenterY(a) - y) - Math.hypot(b.x - x, plateCenterY(b) - y)
        )[0];

/**
 * The markers layer, drawn inside the chart so that a pointer over a marker
 * still moves the crosshair. Recharts clones it with the chart's own props,
 * so its prop names must not match any of those (`width`, `height`, …).
 */
export const PerpsChartOperationMarkers: FC<{
    placed: readonly PlacedMarker[];
    selectable?: boolean;
}> = ({ placed, selectable }) => (
    <g>
        {placed.map(marker => (
            <PerpsChartOperationMarker
                key={marker.group.index}
                kind={marker.kind}
                count={marker.group.operations.length}
                x={marker.x}
                y={marker.y}
                label={marker.group.operations.map(operation => operation.title).join(', ')}
                selectable={selectable}
            />
        ))}
    </g>
);
