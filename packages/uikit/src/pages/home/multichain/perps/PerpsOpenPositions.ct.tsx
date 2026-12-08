import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsOpenPositionsStory } from './PerpsOpenPositionsStory';

// Edge cases the screenshot suite targets:
//   - a long in profit and a short in profit: the total and its percent over the summed margin.
//   - one position at a loss: red total.
//   - a position without leverage and a 30-digit worth.
//   - no positions: nothing is rendered.

const BTC: PerpsPositionSummary = {
    positionId: '1',
    marketId: 1,
    symbol: 'BTC',
    side: 'long',
    baseSize: 0.00781,
    notionalUsd: 540,
    marginUsd: 20,
    equityUsd: 20.5,
    leverage: 27,
    entryPrice: 66541.7,
    liquidationPrice: 64141.75,
    unrealizedPnlUsd: 0.5,
    realizedPnlUsd: 0
};

const ETH: PerpsPositionSummary = {
    ...BTC,
    positionId: '0',
    marketId: 0,
    symbol: 'ETH',
    side: 'short',
    marginUsd: 100.07,
    equityUsd: 106.25,
    leverage: 8,
    unrealizedPnlUsd: 6.18
};

screenshot(
    'PerpsOpenPositions two in profit',
    () => <PerpsOpenPositionsStory positions={[BTC, ETH]} />,
    'mobile'
);

screenshot(
    'PerpsOpenPositions one at a loss',
    () => (
        <PerpsOpenPositionsStory
            positions={[{ ...BTC, equityUsd: 17.4, unrealizedPnlUsd: -2.6 }]}
        />
    ),
    'mobile'
);

screenshot(
    'PerpsOpenPositions long values',
    () => (
        <PerpsOpenPositionsStory
            positions={[
                {
                    ...BTC,
                    symbol: 'A_VERY_LONG_MARKET_NAME',
                    leverage: undefined,
                    equityUsd: 1.83e29,
                    unrealizedPnlUsd: 1.83e29
                }
            ]}
        />
    ),
    'mobile'
);

test('PerpsOpenPositions totals over the summed margin and opens a market', async ({ mount }) => {
    const component = await mount(<PerpsOpenPositionsStory positions={[BTC, ETH]} />);
    await expect(component.getByText(/126\.75/)).toBeVisible();
    await expect(component.getByText('+5.56%')).toBeVisible();

    await component.getByText('ETH').click();
    await expect(component).toHaveAttribute('data-opened', '0');
});

test('PerpsOpenPositions renders nothing without a position', async ({ mount }) => {
    const component = await mount(<PerpsOpenPositionsStory positions={[]} />);
    await expect(component.getByText('Open positions')).toHaveCount(0);
});
