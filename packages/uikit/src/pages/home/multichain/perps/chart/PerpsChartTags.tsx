import { FC, useLayoutEffect, useRef, useState } from 'react';

import { formatPerpsAxisPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import {
    PERPS_CHART_AXIS_WIDTH,
    PERPS_CHART_MONO,
    PERPS_CHART_TAG_HEIGHT as TAG_HEIGHT,
    PERPS_CHART_TIME_AXIS_HEIGHT as TIME_AXIS_HEIGHT
} from './perpsChartGeometry';

const TAG_PADDING = 4;

/** The rendered width of an SVG text, so its plate ends where the text does. */
const useTextWidth = (text: string, estimate: number) => {
    const ref = useRef<SVGTextElement>(null);
    const [width, setWidth] = useState(estimate);
    useLayoutEffect(() => {
        const measured = ref.current?.getBBox().width;
        if (measured) setWidth(measured);
    }, [text]);
    return [ref, width] as const;
};

/** A price in the axis column, on a tinted plate, level with the line it names. */
export const PriceTag: FC<{
    viewBox?: { x: number; y: number; width: number };
    price: number;
    color: string;
    plate: string;
    plateOpacity: number;
}> = ({ viewBox, price, color, plate, plateOpacity }) => {
    const text = formatPerpsAxisPrice(price);
    const [textRef, textWidth] = useTextWidth(text, PERPS_CHART_AXIS_WIDTH - 16);
    if (!viewBox) return null;
    const left = viewBox.x + viewBox.width + 4;
    const plateWidth = Math.min(textWidth + TAG_PADDING * 2, PERPS_CHART_AXIS_WIDTH - 8);
    return (
        <g>
            <rect
                x={left}
                y={viewBox.y - TAG_HEIGHT / 2}
                width={plateWidth}
                height={TAG_HEIGHT}
                rx={4}
                fill="var(--tk-background-page)"
            />
            <rect
                x={left}
                y={viewBox.y - TAG_HEIGHT / 2}
                width={plateWidth}
                height={TAG_HEIGHT}
                rx={4}
                fill={plate}
                opacity={plateOpacity}
            />
            <text
                ref={textRef}
                x={left + TAG_PADDING}
                y={viewBox.y + 4}
                fontSize={12}
                fontFamily={PERPS_CHART_MONO}
                fill={color}
            >
                {text}
            </text>
        </g>
    );
};

export interface PerpsChartMarker {
    price: number;
    label: string;
    tone: 'entry' | 'liquidation' | 'takeProfit' | 'stopLoss';
}

export const MARKER_COLOR: Record<PerpsChartMarker['tone'], string> = {
    entry: 'var(--tk-accent-purple)',
    liquidation: 'var(--tk-accent-red)',
    takeProfit: 'var(--tk-accent-blue)',
    stopLoss: 'var(--tk-accent-orange)'
};
export const MARKER_LINE_OPACITY = 0.32;
const MARKER_TAG_LEFT = 16;
const TAG_GAP = 2;

/**
 * A level's name and price in one tag at the plot's left edge. A level beyond
 * the bars has an arrow towards it.
 */
export const MarkerTag: FC<{
    viewBox?: { x: number; y: number; width: number };
    marker: PerpsChartMarker;
    pinned?: 'above' | 'below';
}> = ({ viewBox, marker, pinned }) => {
    const text = [
        marker.label.toUpperCase(),
        formatPerpsAxisPrice(marker.price),
        pinned && (pinned === 'above' ? '↑' : '↓')
    ]
        .filter(Boolean)
        .join(' ');
    const [textRef, textWidth] = useTextWidth(text, text.length * 7.2);
    if (!viewBox) return null;
    const color = MARKER_COLOR[marker.tone];
    const tagWidth = textWidth + TAG_PADDING * 2;
    return (
        <g>
            <rect
                x={viewBox.x + MARKER_TAG_LEFT}
                y={viewBox.y - TAG_HEIGHT / 2}
                width={tagWidth}
                height={TAG_HEIGHT}
                rx={4}
                fill="var(--tk-background-page)"
            />
            <rect
                x={viewBox.x + MARKER_TAG_LEFT}
                y={viewBox.y - TAG_HEIGHT / 2}
                width={tagWidth}
                height={TAG_HEIGHT}
                rx={4}
                fill={color}
                opacity={0.16}
            />
            <text
                ref={textRef}
                x={viewBox.x + MARKER_TAG_LEFT + TAG_PADDING}
                y={viewBox.y + 4}
                fontSize={12}
                fontFamily={PERPS_CHART_MONO}
                fill={color}
            >
                {text}
            </text>
        </g>
    );
};

interface PlacedTag {
    marker: PerpsChartMarker;
    /** Where the tag's middle sits, in pixels from the plot's top. */
    y: number;
    pinned?: 'above' | 'below';
}

/**
 * Where each level's tag goes, as on iOS: a level beyond the bars pins its tag
 * to the nearer edge, the farthest outermost, and the tags of the levels in
 * between move apart until none covers another or a pinned one. Tags keep
 * clear of the top edge and of `bottomInset`.
 */
export const placeMarkerTags = (
    markers: readonly PerpsChartMarker[],
    toY: (price: number) => number,
    plotHeight: number,
    bottomInset: number
): PlacedTag[] => {
    const step = TAG_HEIGHT + TAG_GAP;
    const minY = TAG_GAP + TAG_HEIGHT / 2;
    const maxY = plotHeight - bottomInset - TAG_GAP - TAG_HEIGHT / 2;
    const levels = markers.map(marker => ({ marker, y: toY(marker.price) }));
    const above = levels.filter(level => level.y < 0).sort((a, b) => a.y - b.y);
    const below = levels.filter(level => level.y > plotHeight).sort((a, b) => b.y - a.y);
    const inside = levels
        .filter(level => level.y >= 0 && level.y <= plotHeight)
        .sort((a, b) => a.y - b.y);

    let floor = minY + above.length * step;
    const insideY = inside.map(level => {
        const y = Math.max(Math.min(Math.max(level.y, minY), maxY), floor);
        floor = y + step;
        return y;
    });
    let ceiling = maxY - below.length * step;
    for (let index = insideY.length - 1; index >= 0; index--) {
        insideY[index] = Math.min(insideY[index], ceiling);
        ceiling = insideY[index] - step;
    }

    return [
        ...above.map(({ marker }, index) => ({
            marker,
            y: minY + index * step,
            pinned: 'above' as const
        })),
        ...inside.map(({ marker }, index) => ({ marker, y: insideY[index] })),
        ...below.map(({ marker }, index) => ({
            marker,
            y: maxY - index * step,
            pinned: 'below' as const
        }))
    ];
};

/** The crosshair's time under the plot, centred on its vertical line. */
export const TimeTag: FC<{
    viewBox?: { x: number; y: number; height: number };
    text: string;
}> = ({ viewBox, text }) => {
    const [textRef, textWidth] = useTextWidth(text, text.length * 7.2);
    if (!viewBox) return null;
    const tagWidth = textWidth + TAG_PADDING * 2;
    const top = viewBox.y + viewBox.height + (TIME_AXIS_HEIGHT - TAG_HEIGHT) / 2;
    return (
        <g>
            <rect
                x={viewBox.x - tagWidth / 2}
                y={top}
                width={tagWidth}
                height={TAG_HEIGHT}
                rx={4}
                fill="var(--tk-background-content-tint)"
            />
            <text
                ref={textRef}
                x={viewBox.x}
                y={top + 12}
                textAnchor="middle"
                fontSize={12}
                fontFamily={PERPS_CHART_MONO}
                fill="var(--tk-text-primary)"
            >
                {text}
            </text>
        </g>
    );
};
