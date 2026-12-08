import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    PERPS_MARKET_LIST,
    PERPS_MARKETS,
    perpsMarketSummary
} from '../../../../../playwright/perpsFixtures';
import { mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { HomePerpsMarketCard } from './HomePerpsMarketCard';
import { HomePerpsPositionsSection, HomePerpsShelfSection } from './HomePerpsShelf';
import { PerpsLocationStory } from './PerpsLocationStory';

// Edge cases the screenshot suite targets:
//   - the title row with the perps balance and the wallet glyph; without a
//     balance the right side stays empty.
//   - the carousel overflows the column and clips at its edge.
//   - a card with a long ticker and a three-digit leverage, a falling and a
//     flat change.
//   - positions: the three nearest liquidation, a loss in red, then More
//     Positions over the rest.

const WRAP = 'w-[390px] overflow-hidden bg-backgroundPage px-4 py-2';
const MARKETS = PERPS_MARKET_LIST.map(perpsMarketSummary);
const setupPage = mockPerpsImages;

screenshot(
    'HomePerpsShelfSection with balance',
    () => (
        <div className={WRAP}>
            <HomePerpsShelfSection compact={false} markets={MARKETS} balance="$2,712.12" />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'HomePerpsShelfSection without balance',
    () => (
        <div className={WRAP}>
            <HomePerpsShelfSection compact markets={MARKETS.slice(0, 2)} />
        </div>
    ),
    'mobile',
    { setupPage }
);

screenshot(
    'HomePerpsMarketCard edge values',
    () => (
        <div className="flex gap-2 bg-backgroundPage p-4">
            <HomePerpsMarketCard
                market={perpsMarketSummary(PERPS_MARKETS.bonk)}
                onClick={() => {}}
            />
            <HomePerpsMarketCard
                market={perpsMarketSummary(PERPS_MARKETS.pepe)}
                onClick={() => {}}
            />
            <HomePerpsMarketCard
                market={perpsMarketSummary(PERPS_MARKETS.sol)}
                onClick={() => {}}
            />
        </div>
    ),
    'desktop',
    { setupPage }
);

test('HomePerpsShelfSection title opens Perps and a card its market', async ({ mount }) => {
    const c = await mount(
        <PerpsLocationStory>
            <div className={WRAP}>
                <HomePerpsShelfSection compact={false} markets={MARKETS} balance="$2,712.12" />
            </div>
        </PerpsLocationStory>
    );
    await expect(c.getByText('$2,712.12')).toBeVisible();
    await c.getByRole('button', { name: /Perpetuals/ }).click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps');
    await c.getByRole('button', { name: /^ETH/ }).click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps/market/0');
});

test('HomePerpsMarketCard shows leverage and the 24h change', async ({ mount }) => {
    const c = await mount(
        <HomePerpsMarketCard market={perpsMarketSummary(PERPS_MARKETS.pepe)} onClick={() => {}} />
    );
    await expect(c.getByText('3x')).toBeVisible();
    await expect(c.getByText('−12.84%')).toBeVisible();
});

const POSITION: PerpsPositionSummary = {
    positionId: '1',
    marketId: 1,
    symbol: 'BTC',
    side: 'long',
    baseSize: 0.00023,
    notionalUsd: 14.66,
    marginUsd: 2.93,
    equityUsd: 2.93,
    leverage: 5,
    entryPrice: 63750.2,
    liquidationPrice: 51618.3,
    unrealizedPnlUsd: 0.0034,
    realizedPnlUsd: 0,
    markPrice: 63770.2
};

const POSITIONS: PerpsPositionSummary[] = [
    POSITION,
    {
        ...POSITION,
        positionId: '2',
        marketId: 2,
        symbol: 'ETH',
        side: 'short',
        leverage: 10,
        equityUsd: 1.98,
        unrealizedPnlUsd: -0.12,
        entryPrice: 1803.99,
        liquidationPrice: 1950,
        markPrice: 1805
    },
    { ...POSITION, positionId: '3', marketId: 3, symbol: 'SOL', liquidationPrice: 60000 },
    { ...POSITION, positionId: '4', marketId: 4, symbol: 'DOGE', liquidationPrice: 1000 }
];

screenshot(
    'HomePerpsPositionsSection with more',
    () => (
        <div className={WRAP}>
            <HomePerpsPositionsSection compact={false} positions={POSITIONS} balance="$7.59" />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'HomePerpsPositionsSection one position',
    () => (
        <div className={WRAP}>
            <HomePerpsPositionsSection compact positions={[POSITION]} balance="$7.59" />
        </div>
    ),
    'mobile',
    { setupPage }
);
