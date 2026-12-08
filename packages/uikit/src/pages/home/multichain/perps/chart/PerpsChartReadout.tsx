import { FC, ReactNode } from 'react';

import { PerpsChartCandle } from '@tonkeeper/core/dist/service/perps/perpsCandles';
import {
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsSignedUsd,
    formatPerpsUsdShort
} from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useDateTimeFormat } from '../../../../../hooks/useDateTimeFormat';
import { useTranslation } from '../../../../../hooks/translation';
import { cn } from '../../../../../libs/css';
import { diffColorClass } from '../../multichain-utils';
import { PerpsChartType } from '../PerpsChartControls';

/** A row's name on a plate; a tone tints both the plate and the text. */
const Tag: FC<{ children: ReactNode; tone?: 'up' | 'down' }> = ({ children, tone }) => (
    <span
        className={cn(
            'relative shrink-0 overflow-hidden whitespace-nowrap rounded-[4px] px-1.5 text-body3 uppercase',
            tone === 'up' && 'text-accentGreen',
            tone === 'down' && 'text-accentRed',
            !tone && 'bg-backgroundContent text-textSecondary'
        )}
    >
        {tone && <span className="absolute inset-0 bg-current opacity-[0.16]" />}
        <span className="relative">{children}</span>
    </span>
);

/**
 * Rows cut a long value with an ellipsis instead of wrapping: a wrapped row
 * would change the readout's height and shift the chart under the crosshair.
 */
const rowClass = 'flex min-w-0 max-w-full items-center gap-2';

const Value: FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
    <span className={cn('min-w-0 truncate', className)}>{children}</span>
);

const percentChange = (from: number, to: number) => (from > 0 ? ((to - from) / from) * 100 : 0);

/**
 * What the chart's crosshair points at, in place of the live price: the
 * bar's time with its open, close, high, low and volume for candles, or its
 * close and the move since the first bar shown for the line.
 */
export const PerpsChartReadout: FC<{
    candle: PerpsChartCandle;
    chartType: PerpsChartType;
    /** The close of the first bar on screen, which the line's change is counted from. */
    firstClose: number;
}> = ({ candle, chartType, firstClose }) => {
    const { t } = useTranslation();
    const formatDate = useDateTimeFormat();
    const date = formatDate(candle.openedAt, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
    });

    if (chartType === 'line') {
        const change = percentChange(firstClose, candle.close);
        return (
            <div className="flex flex-col gap-1 whitespace-nowrap text-body2">
                <span className="truncate text-textSecondary">{date}</span>
                <span className={rowClass}>
                    <Value className="text-textPrimary">{formatPerpsPrice(candle.close)}</Value>
                    <span className={cn('min-w-0 truncate', diffColorClass(String(change)))}>
                        {formatPerpsSignedUsd(candle.close - firstClose)} (
                        {formatPerpsPriceChange(change)})
                    </span>
                </span>
            </div>
        );
    }

    const change = percentChange(candle.open, candle.close);
    const rising = candle.close >= candle.open;
    return (
        <div className="flex justify-between gap-4 whitespace-nowrap text-body2 text-textPrimary">
            <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-textSecondary">{date}</span>
                <span className={rowClass}>
                    <Tag>{t('perps_chart_open')}</Tag>
                    <Value>{formatPerpsPrice(candle.open)}</Value>
                </span>
                <span className={rowClass}>
                    <Tag tone={rising ? 'up' : 'down'}>{t('perps_chart_close')}</Tag>
                    <Value>{formatPerpsPrice(candle.close)}</Value>
                    <Value className={diffColorClass(String(change))}>
                        {formatPerpsPriceChange(change)}
                    </Value>
                </span>
            </div>
            <div className="flex min-w-0 flex-col items-end gap-0.5 text-textSecondary">
                <span className={rowClass}>
                    <Value>
                        {candle.volume === undefined ? '—' : formatPerpsUsdShort(candle.volume)}
                    </Value>
                    <Tag>{t('perps_chart_volume')}</Tag>
                </span>
                <span className={rowClass}>
                    <Value>{formatPerpsPrice(candle.high)}</Value>
                    <Tag>{t('perps_chart_high')}</Tag>
                </span>
                <span className={rowClass}>
                    <Value>{formatPerpsPrice(candle.low)}</Value>
                    <Tag>{t('perps_chart_low')}</Tag>
                </span>
            </div>
        </div>
    );
};
