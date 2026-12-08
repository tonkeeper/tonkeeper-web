import { FC, useEffect, useRef, useState } from 'react';

import {
    PERPS_CHART_TIMEFRAMES,
    PERPS_CHART_TIMEFRAME_SPEC,
    PerpsChartTimeframe
} from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { useTranslation } from '../../../../hooks/translation';
import IcChartCandles16 from '../../../../icons/components/IcChartCandles16';
import IcChartLine16 from '../../../../icons/components/IcChartLine16';
import IcFullscreen16 from '../../../../icons/components/IcFullscreen16';
import IcFullscreenExit16 from '../../../../icons/components/IcFullscreenExit16';
import { cn } from '../../../../libs/css';

export type PerpsChartType = 'candles' | 'line';

const CHART_TYPES: { value: PerpsChartType; labelKey: string; icon: FC<{ className?: string }> }[] =
    [
        { value: 'candles', labelKey: 'perps_chart_candles', icon: IcChartCandles16 },
        { value: 'line', labelKey: 'perps_chart_line', icon: IcChartLine16 }
    ];

/**
 * The timeframe row under the chart beside the chart type switch. The row
 * scrolls when the column is too narrow for every timeframe, and fades out
 * at its right end while more of it is hidden there.
 */
export const PerpsChartControls: FC<{
    timeframe: PerpsChartTimeframe;
    onTimeframeChange: (timeframe: PerpsChartTimeframe) => void;
    chartType: PerpsChartType;
    onChartTypeChange: (type: PerpsChartType) => void;
    /** Whether the chart fills the window now; unset where it cannot. */
    fullscreen?: boolean;
    onFullscreenChange?: (fullscreen: boolean) => void;
    className?: string;
}> = ({
    timeframe,
    onTimeframeChange,
    chartType,
    onChartTypeChange,
    fullscreen,
    onFullscreenChange,
    className
}) => {
    const { t } = useTranslation();
    const fullscreenLabel = t(
        fullscreen ? 'perps_chart_exit_full_screen' : 'perps_chart_full_screen'
    );
    const nextType = CHART_TYPES.find(type => type.value !== chartType) ?? CHART_TYPES[0];
    const rowRef = useRef<HTMLDivElement>(null);
    const [hiddenRight, setHiddenRight] = useState(false);

    const measure = () => {
        const row = rowRef.current;
        if (row) setHiddenRight(row.scrollWidth - row.scrollLeft - row.clientWidth > 1);
    };

    useEffect(() => {
        const row = rowRef.current;
        if (!row) return;
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(row);
        return () => observer.disconnect();
    }, []);

    return (
        <div className={cn('flex items-center gap-2', className ?? 'py-[14px] pl-4 pr-5')}>
            <div className="relative min-w-0 flex-1">
                <div
                    ref={rowRef}
                    onScroll={measure}
                    className="flex items-center overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                    {PERPS_CHART_TIMEFRAMES.map(value => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={value === timeframe}
                            onClick={() => onTimeframeChange(value)}
                            className={cn(
                                'w-14 shrink-0 cursor-pointer rounded-[18px] py-2 text-center text-label2 text-buttonSecondaryForeground transition-colors duration-100',
                                value === timeframe
                                    ? 'bg-buttonSecondaryBackground hover:bg-buttonSecondaryBackgroundHighlighted'
                                    : 'hover:bg-backgroundHighlighted'
                            )}
                        >
                            {PERPS_CHART_TIMEFRAME_SPEC[value].label}
                        </button>
                    ))}
                </div>
                {hiddenRight && (
                    <div className="pointer-events-none absolute inset-y-0 right-0 w-[38px] bg-gradient-to-l from-backgroundPage" />
                )}
            </div>
            {/* One button for the whole switch: a click anywhere on it turns to the other type. */}
            <button
                type="button"
                aria-label={t(nextType.labelKey)}
                onClick={() => onChartTypeChange(nextType.value)}
                className="group/type flex h-10 shrink-0 cursor-pointer rounded-[20px] bg-backgroundContent p-1 shadow-[0_4px_16px_rgba(0,0,0,0.12),0_16px_64px_rgba(0,0,0,0.24)]"
            >
                {CHART_TYPES.map(({ value, icon: Icon }) => (
                    <span
                        key={value}
                        className={cn(
                            'flex items-center justify-center rounded-full p-2 transition-colors duration-100',
                            value === chartType
                                ? 'bg-backgroundContentAttention text-iconPrimary'
                                : 'text-iconSecondary group-hover/type:text-iconPrimary'
                        )}
                    >
                        <Icon className="size-4" />
                    </span>
                ))}
            </button>
            {onFullscreenChange && (
                <span className="group relative shrink-0">
                    <button
                        type="button"
                        aria-label={fullscreenLabel}
                        onClick={() => onFullscreenChange(!fullscreen)}
                        className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-backgroundContent text-iconPrimary transition-colors duration-100 hover:bg-backgroundContentTint"
                    >
                        {fullscreen ? (
                            <IcFullscreenExit16 className="size-4" />
                        ) : (
                            <IcFullscreen16 className="size-4" />
                        )}
                    </button>
                    {/* In full screen the controls sit in the top bar, where a hint above would leave the window. */}
                    <span
                        role="tooltip"
                        className={cn(
                            'pointer-events-none absolute right-0 z-10 whitespace-nowrap rounded-[8px] bg-backgroundContentTint px-3 py-2 text-label2 text-textPrimary opacity-0 transition-opacity duration-100 group-hover:opacity-100',
                            fullscreen ? 'top-full mt-1' : 'bottom-full mb-1'
                        )}
                    >
                        {fullscreenLabel}
                    </span>
                </span>
            )}
        </div>
    );
};
