import { FC, useState } from 'react';

import { PerpsChartCandle } from '@tonkeeper/core/dist/service/perps/perpsCandles';

import { PerpsChartType } from '../PerpsChartControls';
import { PerpsChartOperationsSheet } from './PerpsChartOperationsSheet';
import { PerpsChartOperationTooltip } from './PerpsChartOperationTooltip';
import { PerpsChartPlot } from './PerpsChartPlot';
import { PerpsChartOperation } from './usePerpsChartOperations';

const HOUR = 3_600_000;
const START = Date.UTC(2026, 0, 25, 9);
const CLOSES = [66010, 66090, 66040, 66180, 66300, 66260, 66410, 66520, 66480, 66640];

const CANDLES: PerpsChartCandle[] = CLOSES.map((close, index) => {
    const open = index === 0 ? close - 40 : CLOSES[index - 1];
    return {
        openedAt: START + index * HOUR,
        open,
        high: Math.max(open, close) + 35,
        low: Math.min(open, close) - 30,
        close,
        volume: 1 + (index % 5)
    };
});

const at = (bar: number, minutes: number) => START + bar * HOUR + minutes * 60_000;

const OPENED: PerpsChartOperation = {
    id: 'opened',
    timestamp: at(1, 12),
    buy: true,
    title: 'Opened long',
    size: '0.0010 BTC',
    sizeChange: '+0.0010 BTC',
    price: '$66,090.00',
    amount: '$66.09',
    leverage: '10x'
};

const REDUCED: PerpsChartOperation = {
    id: 'reduced',
    timestamp: at(4, 30),
    buy: false,
    title: 'Reduced long',
    size: '0.0005 BTC',
    sizeChange: '−0.0005 BTC',
    price: '$66,266.19',
    amount: '$33.05',
    leverage: '10x',
    pnl: { text: '+ $1.20', positive: true }
};

const ADDED: PerpsChartOperation = {
    id: 'added',
    timestamp: at(6, 4),
    buy: true,
    title: 'Added to long',
    size: '0.0003 BTC',
    sizeChange: '+0.0003 BTC',
    price: '$66,412.30',
    amount: '$19.92',
    leverage: '10x'
};

const CLOSED: PerpsChartOperation = {
    id: 'closed',
    timestamp: at(6, 48),
    buy: false,
    title: 'Closed long',
    size: '0.0008 BTC',
    sizeChange: '−0.0008 BTC',
    price: '$66,400.00',
    amount: '$53.12',
    leverage: '10x',
    pnl: { text: '− $0.69', positive: false }
};

const SHORT_OPENED: PerpsChartOperation = {
    id: 'short-opened',
    timestamp: at(8, 20),
    buy: false,
    title: 'Opened short',
    size: '0.0010 BTC',
    sizeChange: '+0.0010 BTC',
    price: '$66,480.00',
    amount: '$66.48',
    leverage: '5x'
};

const OPERATIONS = [OPENED, REDUCED, ADDED, CLOSED, SHORT_OPENED];

const formatTime = (timestamp: number) => new Date(timestamp).toISOString().slice(11, 16);

/**
 * The plot with the account's trades: a buy on bar 1, a sell on bar 4, two
 * trades on bar 6 and a sell on bar 8. A tap on a marker opens its sheet.
 */
export const PerpsChartOperationsPlotStory: FC<{ chartType?: PerpsChartType }> = ({
    chartType = 'candles'
}) => {
    const [selected, setSelected] = useState<readonly PerpsChartOperation[]>();
    return (
        <div className="w-[390px] bg-backgroundPage">
            <PerpsChartPlot
                candles={CANDLES}
                chartType={chartType}
                width={390}
                formatTime={formatTime}
                formatCrosshairTime={formatTime}
                operations={OPERATIONS}
                onOperationsSelect={setSelected}
            />
            {selected && (
                <PerpsChartOperationsSheet
                    operations={selected}
                    onClose={() => setSelected(undefined)}
                />
            )}
        </div>
    );
};

const TOOLTIP_OPERATIONS: Record<string, PerpsChartOperation[]> = {
    opened: [OPENED],
    reduced: [REDUCED],
    closed: [CLOSED],
    several: [ADDED, CLOSED]
};

export const PerpsChartOperationTooltipStory: FC<{
    variant: 'opened' | 'reduced' | 'closed' | 'several';
}> = ({ variant }) => (
    <div className="inline-block bg-backgroundPage p-4">
        <PerpsChartOperationTooltip operations={TOOLTIP_OPERATIONS[variant]} />
    </div>
);

export const PerpsChartOperationsSheetStory: FC<{ variant: 'reduced' | 'added' | 'several' }> = ({
    variant
}) => (
    <PerpsChartOperationsSheet
        operations={
            variant === 'several'
                ? [OPENED, ADDED, REDUCED]
                : variant === 'added'
                ? [ADDED]
                : [REDUCED]
        }
        onClose={() => undefined}
    />
);
