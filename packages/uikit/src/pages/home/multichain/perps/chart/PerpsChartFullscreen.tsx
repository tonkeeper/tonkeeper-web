import { FC, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import {
    PerpsChartCandle,
    PerpsChartTimeframe
} from '@tonkeeper/core/dist/service/perps/perpsCandles';
import {
    formatPerpsAxisPrice,
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsSignedUsd,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { cn } from '../../../../../libs/css';
import { Button } from '../../../../../primitives';
import { usePerpsCandles } from '../../../../../state/perps/usePerpsCandles';
import { diffColorClass } from '../../multichain-utils';
import { TokenImage } from '../../TokenImage';
import { PerpsChartControls, PerpsChartType } from '../PerpsChartControls';
import { formatPerpsSignedChange, perpsLivePriceChange } from '../PerpsMarketHero';
import { PerpsChart, PerpsChartScrub, perpsCandlesWithLivePrice } from './PerpsChart';
import { usePerpsPositionMarkers } from './usePerpsPositionMarkers';

const OHLC: { letter: string; value: (candle: PerpsChartCandle) => number }[] = [
    { letter: 'O', value: candle => candle.open },
    { letter: 'H', value: candle => candle.high },
    { letter: 'L', value: candle => candle.low },
    { letter: 'C', value: candle => candle.close }
];

/**
 * The chart over the whole window: the market and its live price in the top
 * bar beside the chart controls, the open, high, low and close of the bar
 * under the crosshair (the last bar without one), and Long / Short under the
 * plot. Esc leaves it, unless `escapeBlocked` says something above it owns
 * the key.
 */
export const PerpsChartFullscreen: FC<{
    details: PerpsMarketDetails;
    /** The live mark price, as a decimal string. */
    livePrice?: string;
    timeframe: PerpsChartTimeframe;
    onTimeframeChange: (timeframe: PerpsChartTimeframe) => void;
    chartType: PerpsChartType;
    onChartTypeChange: (type: PerpsChartType) => void;
    escapeBlocked?: boolean;
    onExit: () => void;
    onLong?: () => void;
    onShort?: () => void;
    /** The position held on this market: its levels, its worth, and its actions in the bottom bar. */
    position?: PerpsPositionSummary;
    onEdit?: () => void;
    onCashOut?: () => void;
}> = ({
    details,
    livePrice,
    timeframe,
    onTimeframeChange,
    chartType,
    onChartTypeChange,
    escapeBlocked,
    onExit,
    onLong,
    onShort,
    position,
    onEdit,
    onCashOut
}) => {
    const { t } = useTranslation();
    const [scrub, setScrub] = useState<PerpsChartScrub | null>(null);
    const { data } = usePerpsCandles(details.ticker, timeframe);
    const markers = usePerpsPositionMarkers(position, true);

    useEffect(() => {
        if (escapeBlocked) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onExit();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [escapeBlocked, onExit]);

    const { market } = details;
    const { price, changePercent, changeAmount } = perpsLivePriceChange({
        snapshotPrice: market.markPrice || market.lastPrice,
        snapshotChangePercent: market.priceChange24h,
        markPrice: livePrice
    });
    const lastCandles = perpsCandlesWithLivePrice(
        (data ?? []).slice(-1),
        livePrice === undefined ? undefined : Number(livePrice)
    );
    const candle = scrub?.candle ?? lastCandles[0];

    return createPortal(
        <div
            role="dialog"
            aria-modal
            aria-label={details.name}
            className="fixed inset-0 z-40 flex flex-col bg-backgroundPage"
        >
            <div className="flex h-[72px] shrink-0 items-center justify-between gap-4 px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <TokenImage
                        src={details.image}
                        className="size-10 shrink-0 rounded-full bg-backgroundContent"
                    />
                    <div className="flex min-w-0 flex-col">
                        <span className="truncate text-label1 text-textPrimary">
                            {details.name}
                        </span>
                        <span className="text-label3 text-textSecondary">
                            {t('perps_perpetual')}
                        </span>
                    </div>
                    <div className="h-8 w-px shrink-0 bg-separatorCommon" />
                    <div className="flex shrink-0 flex-col whitespace-nowrap">
                        <span className="text-h3 text-textPrimary">
                            {price ? formatPerpsPrice(price) : '—'}
                        </span>
                        <span
                            className={cn(
                                'flex min-h-4 gap-2 text-label3',
                                diffColorClass(changePercent?.toString())
                            )}
                        >
                            {changePercent && (
                                <>
                                    <span>{formatPerpsPriceChange(changePercent)}</span>
                                    {changeAmount && (
                                        <span>{formatPerpsSignedChange(changeAmount)}</span>
                                    )}
                                </>
                            )}
                        </span>
                    </div>
                    {position && (
                        <div className="flex shrink-0 flex-col whitespace-nowrap pl-3">
                            <span className="flex items-center gap-1.5 text-label3 text-textSecondary">
                                {t('perps_position_title')}
                                <span
                                    className={cn(
                                        'relative overflow-hidden rounded px-1 text-[10px] font-medium uppercase leading-[14px]',
                                        position.side === 'long'
                                            ? 'text-accentGreen'
                                            : 'text-accentRed'
                                    )}
                                >
                                    <span className="absolute inset-0 bg-current opacity-[0.16]" />
                                    <span className="relative">
                                        {t(position.side === 'long' ? 'perps_long' : 'perps_short')}
                                        {position.leverage !== undefined &&
                                            ` ${formatPerpsLeverage(position.leverage)}`}
                                    </span>
                                </span>
                            </span>
                            <span className="flex items-center gap-2 text-label2 text-textPrimary">
                                {formatPerpsUsd(position.equityUsd)}
                                <span
                                    className={cn(
                                        'text-label3',
                                        diffColorClass(String(position.unrealizedPnlUsd))
                                    )}
                                >
                                    {formatPerpsSignedUsd(position.unrealizedPnlUsd)}
                                </span>
                            </span>
                        </div>
                    )}
                </div>
                <div className="min-w-0 max-w-[528px] flex-1">
                    <PerpsChartControls
                        timeframe={timeframe}
                        onTimeframeChange={onTimeframeChange}
                        chartType={chartType}
                        onChartTypeChange={onChartTypeChange}
                        fullscreen
                        onFullscreenChange={onExit}
                        className="justify-end"
                    />
                </div>
            </div>

            <div className="flex min-h-4 shrink-0 gap-3 px-6 pt-2 text-label3">
                {candle &&
                    OHLC.map(({ letter, value }) => (
                        <span key={letter} className="flex gap-1">
                            <span className="text-textTertiary">{letter}</span>
                            <span className="text-textSecondary">
                                {formatPerpsAxisPrice(value(candle))}
                            </span>
                        </span>
                    ))}
            </div>

            <div className="min-h-0 flex-1 px-6 pt-1">
                <PerpsChart
                    ticker={details.ticker}
                    timeframe={timeframe}
                    chartType={chartType}
                    livePrice={livePrice}
                    fill
                    markers={markers}
                    operationsOf={{
                        marketId: details.market.marketIndex,
                        symbol: details.market.symbol,
                        sizeDecimals: details.market.sizeDecimals
                    }}
                    onScrub={setScrub}
                />
            </div>

            <div className="flex shrink-0 items-center gap-3 px-6 py-4">
                <span className="min-w-0 flex-1 truncate text-label3 text-textTertiary">
                    {t('perps_chart_exit_full_screen_hint')}
                </span>
                {position ? (
                    <>
                        <Button
                            variant="tertiary"
                            size="large"
                            className="!w-[200px] shrink-0"
                            onClick={onEdit}
                        >
                            {t('perps_position_edit')}
                        </Button>
                        <Button
                            variant="primaryBlue"
                            size="large"
                            className="!w-[200px] shrink-0"
                            onClick={onCashOut}
                        >
                            {t('perps_position_cash_out')}
                        </Button>
                    </>
                ) : (
                    <>
                        <Button
                            variant="primaryBlue"
                            size="large"
                            className="!w-[200px] shrink-0"
                            onClick={onLong}
                        >
                            {t('perps_long')}
                        </Button>
                        <Button
                            variant="primaryBlue"
                            size="large"
                            className="!w-[200px] shrink-0"
                            onClick={onShort}
                        >
                            {t('perps_short')}
                        </Button>
                    </>
                )}
            </div>
        </div>,
        document.body
    );
};
