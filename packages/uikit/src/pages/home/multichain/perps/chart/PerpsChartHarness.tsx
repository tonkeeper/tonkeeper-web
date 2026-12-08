import { FC, useState } from 'react';

import { PerpsChartTimeframe } from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { PerpsChartType } from '../PerpsChartControls';
import { PerpsChart, PerpsChartScrub } from './PerpsChart';
import { PerpsChartMarker } from './PerpsChartPlot';
import { PerpsChartReadout } from './PerpsChartReadout';

/** The chart under the readout of its crosshair, at the mockup's width. */
export const PerpsChartHarness: FC<{
    chartType?: PerpsChartType;
    timeframe?: PerpsChartTimeframe;
    livePrice?: string;
    markers?: readonly PerpsChartMarker[];
}> = ({ chartType = 'candles', timeframe = 'h1', livePrice, markers }) => {
    const [scrub, setScrub] = useState<PerpsChartScrub | null>(null);
    return (
        <div className="w-[390px] bg-backgroundPage">
            <div data-testid="perps-chart-readout" className="min-h-[68px] px-6 py-1">
                {scrub && (
                    <PerpsChartReadout
                        candle={scrub.candle}
                        chartType={chartType}
                        firstClose={scrub.firstClose}
                    />
                )}
            </div>
            <PerpsChart
                ticker="BTC/USD"
                timeframe={timeframe}
                chartType={chartType}
                livePrice={livePrice}
                markers={markers}
                onScrub={setScrub}
            />
        </div>
    );
};
