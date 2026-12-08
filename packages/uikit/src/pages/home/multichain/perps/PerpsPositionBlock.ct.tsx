import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsPositionBlockStory } from './PerpsPositionBlockStory';

// Edge cases the screenshot suite targets:
//   - a long in profit: green PnL and LONG tag, liquidation below the mark.
//   - a short at a loss: red PnL and SHORT tag, liquidation above the mark.
//   - the size shown in the base asset after the toggle.
//   - no leverage, no funding and no liquidation price from the venue.
//   - 30-digit values stay inside the cards.
//   - loading: titles, labels, hints and rows stay; each value is a bar.

const LONG: PerpsPositionSummary = {
    positionId: '1',
    marketId: 1,
    symbol: 'BTC',
    side: 'long',
    baseSize: 0.00781,
    notionalUsd: 540,
    marginUsd: 20,
    equityUsd: 20.5,
    leverage: 27,
    roiPercent: 2.5,
    entryPrice: 66541.7,
    liquidationPrice: 64141.75,
    unrealizedPnlUsd: 0.5,
    realizedPnlUsd: 0,
    fundingPaidUsd: 0.02,
    markPrice: 66141.7
};

const SHORT: PerpsPositionSummary = {
    ...LONG,
    side: 'short',
    equityUsd: 18.25,
    roiPercent: -8.75,
    unrealizedPnlUsd: -1.75,
    liquidationPrice: 68890.1,
    fundingPaidUsd: -0.04
};

screenshot(
    'PerpsPositionBlock long in profit',
    () => <PerpsPositionBlockStory position={LONG} />,
    'mobile'
);

screenshot(
    'PerpsPositionBlock short at a loss',
    () => <PerpsPositionBlockStory position={SHORT} />,
    'mobile'
);

screenshot(
    'PerpsPositionBlock size in base',
    () => <PerpsPositionBlockStory position={LONG} />,
    'mobile',
    {
        interact: async component => {
            await component.getByRole('button', { name: /540/ }).click();
        }
    }
);

screenshot(
    'PerpsPositionBlock bare',
    () => (
        <PerpsPositionBlockStory
            position={{
                ...LONG,
                leverage: undefined,
                roiPercent: undefined,
                fundingPaidUsd: undefined,
                liquidationPrice: 0
            }}
        />
    ),
    'mobile'
);

screenshot(
    'PerpsPositionBlock long values',
    () => (
        <PerpsPositionBlockStory
            position={{
                ...LONG,
                notionalUsd: 1.83e29,
                equityUsd: 1.83e29,
                unrealizedPnlUsd: 1.83e29,
                entryPrice: 1.83e29,
                liquidationPrice: 1.83e29
            }}
        />
    ),
    'mobile'
);

screenshot(
    'PerpsPositionBlock loading',
    () => <PerpsPositionBlockStory position={undefined} />,
    'mobile'
);

test('PerpsPositionBlock loading keeps the labels and rows', async ({ mount }) => {
    const component = await mount(<PerpsPositionBlockStory position={undefined} />);
    await expect(component.getByText('Your position')).toBeVisible();
    await expect(component.getByText('Liquidation price')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Adjust Margin' })).toBeVisible();
    await expect(component.getByText('Long', { exact: true })).toHaveCount(0);
});

test('PerpsPositionBlock flips the size and reports its rows', async ({ mount }) => {
    const component = await mount(<PerpsPositionBlockStory position={LONG} />);

    await component.getByRole('button', { name: /540/ }).click();
    await expect(component.getByText(/0\.00781 BTC/)).toBeVisible();

    await component.getByRole('button', { name: 'Share' }).click();
    await expect(component).toHaveAttribute('data-pressed', 'share');
    await component.getByRole('button', { name: 'Adjust Margin' }).click();
    await expect(component).toHaveAttribute('data-pressed', 'margin');
    await component.getByRole('button', { name: 'Set Auto Close' }).click();
    await expect(component).toHaveAttribute('data-pressed', 'auto-close');
});
