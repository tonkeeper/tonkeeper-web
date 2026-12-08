import type { Page } from 'playwright-core';

import { expect, screenshot, test } from '../../../../../playwright/test';
import { PERPS_MARKET_LIST, PerpsMarketFixture } from '../../../../../playwright/perpsFixtures';
import { mockPerpsCatalog, mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { PerpsLocationStory } from '../perps/PerpsLocationStory';
import { TradePerpsShelf } from './TradePerpsShelf';

// Edge cases the screenshot suite targets:
//   - two full rows of four from a ten-market page, each cell with its
//     leverage tag; long tickers truncate inside the cell.
//   - loading masks eight placeholder cells under the title.

const WRAP = 'w-[390px] bg-backgroundPage px-4 py-2';

/** The catalog's smallest page: ten markets, of which the shelf shows eight. */
const TEN_MARKETS: PerpsMarketFixture[] = [
    ...PERPS_MARKET_LIST,
    ...PERPS_MARKET_LIST.slice(0, 4).map(market => ({
        ...market,
        marketId: market.marketId + 1000,
        symbol: `${market.symbol}2`
    }))
];

const catalog = (answer: Parameters<typeof mockPerpsCatalog>[1]) => async (page: Page) => {
    await mockPerpsImages(page);
    await mockPerpsCatalog(page, answer);
};

screenshot(
    'TradePerpsShelf loaded',
    () => (
        <div className={WRAP}>
            <TradePerpsShelf />
        </div>
    ),
    'desktop',
    {
        setupPage: catalog({ markets: TEN_MARKETS }),
        interact: async component => {
            await expect(component.getByText('1000BONK')).toBeVisible();
        }
    }
);

screenshot(
    'TradePerpsShelf loading',
    () => (
        <div className={WRAP}>
            <TradePerpsShelf />
        </div>
    ),
    'desktop',
    { setupPage: catalog('pending') }
);

test('TradePerpsShelf asks for ten markets by volume and shows eight', async ({ mount, page }) => {
    const requests: URLSearchParams[] = [];
    await catalog(query => {
        requests.push(query);
        return { markets: TEN_MARKETS };
    })(page);
    const c = await mount(
        <div className={WRAP}>
            <TradePerpsShelf />
        </div>
    );
    await expect(c.getByRole('button', { name: /^ETH2 / })).toBeVisible();
    await expect(c.getByRole('button', { name: /^\S+ \d+x / })).toHaveCount(8);
    await expect(c.getByRole('button', { name: /^SOL2 / })).toHaveCount(0);
    expect(requests[0].get('page_size')).toBe('10');
    expect(requests[0].get('sort')).toBe('volume_24h');
});

test('TradePerpsShelf hides when the markets fail to load', async ({ mount, page }) => {
    let answered = false;
    await catalog(() => {
        answered = true;
        return 'error';
    })(page);
    const c = await mount(
        <div className={WRAP}>
            <TradePerpsShelf />
        </div>
    );
    await expect.poll(() => answered).toBe(true);
    await expect(c.getByText('Trending Perpetuals')).toHaveCount(0);
});

test('TradePerpsShelf title opens Perps and a cell its market', async ({ mount, page }) => {
    await catalog({ markets: TEN_MARKETS })(page);
    const c = await mount(
        <PerpsLocationStory>
            <div className={WRAP}>
                <TradePerpsShelf />
            </div>
        </PerpsLocationStory>
    );
    await c.getByText('Trending Perpetuals').click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps');
    await c.getByText('XAU').click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps/market/92');
});
