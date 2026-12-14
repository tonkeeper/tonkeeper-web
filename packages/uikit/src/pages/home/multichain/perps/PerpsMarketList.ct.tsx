import type { Page } from 'playwright-core';

import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    PERPS_MARKET_LIST,
    PERPS_MARKETS,
    perpsMarketSummary,
    perpsMarkPrices,
    perpsTicker
} from '../../../../../playwright/perpsFixtures';
import { mockHermes, mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { PerpsLocationStory } from './PerpsLocationStory';
import { PerpsMarketList } from './PerpsMarketList';

// Edge cases the screenshot suite targets:
//   - live mark prices replace the catalog snapshot in every row.
//   - first load masks placeholder rows; a failed first load is a retry row
//     in place of the card.
//   - the next page loading or failing shows under the rows already loaded.

const WRAP = 'w-[390px] bg-backgroundPage p-4';
const MARKETS = PERPS_MARKET_LIST.map(perpsMarketSummary);
const LIVE_PRICES = {
    'BTC/USD': '98206.85',
    'ETH/USD': '3398.02',
    'SOL/USD': '183.1',
    'XAU/USD': '2651.9',
    'PEPE/USD': '0.00001198',
    '1000BONK/USD': '0.032204'
};
const noop = () => {};

const listProps = {
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: noop,
    refetch: noop,
    from: 'markets' as const
};

const withLivePrices = async (page: Page) => {
    await mockPerpsImages(page);
    await mockHermes(page, LIVE_PRICES);
};

screenshot(
    'PerpsMarketList live prices',
    () => (
        <div className={WRAP}>
            <PerpsMarketList {...listProps} markets={MARKETS} />
        </div>
    ),
    'desktop',
    {
        setupPage: withLivePrices,
        hooksConfig: { deviceSession: true },
        interact: async component => {
            await expect(component.getByText(/98,206\.85/)).toBeVisible();
        }
    }
);

screenshot('PerpsMarketList first load', () => (
    <div className={WRAP}>
        <PerpsMarketList {...listProps} markets={undefined} />
    </div>
));

screenshot('PerpsMarketList first load failed', () => (
    <div className={WRAP}>
        <PerpsMarketList {...listProps} markets={undefined} isError />
    </div>
));

screenshot(
    'PerpsMarketList next page loading',
    () => (
        <div className={WRAP}>
            <PerpsMarketList
                {...listProps}
                markets={MARKETS.slice(0, 3)}
                hasNextPage
                isFetchingNextPage
            />
        </div>
    ),
    'desktop',
    { setupPage: mockPerpsImages }
);

screenshot(
    'PerpsMarketList next page failed',
    () => (
        <div className={WRAP}>
            <PerpsMarketList {...listProps} markets={MARKETS.slice(0, 3)} hasNextPage isError />
        </div>
    ),
    'desktop',
    { setupPage: mockPerpsImages }
);

test('PerpsMarketList updates a price in place without reordering', async ({ mount, page }) => {
    const hermes = await mockHermes(page, perpsMarkPrices(PERPS_MARKET_LIST));
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketList {...listProps} markets={MARKETS} />
        </div>,
        { hooksConfig: { deviceSession: true } }
    );
    await expect(c.getByText(/3,412\.18/)).toBeVisible();

    hermes.push({ [perpsTicker(PERPS_MARKETS.eth)]: '99999.5' });

    await expect(c.getByText(/99,999\.50/)).toBeVisible();
    await expect(c.getByText(/3,412\.18/)).toHaveCount(0);
    const symbols = await c.getByText(/^(BTC|ETH|SOL)$/).allInnerTexts();
    expect(symbols).toEqual(['BTC', 'ETH', 'SOL']);
});

test('PerpsMarketList opens the market of a clicked row', async ({ mount }) => {
    const c = await mount(
        <PerpsLocationStory>
            <div className={WRAP}>
                <PerpsMarketList {...listProps} markets={MARKETS} />
            </div>
        </PerpsLocationStory>
    );
    await c.getByText('XAU').click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps/market/92');
});

test('PerpsMarketList retries a failed first load with refetch', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketList
                {...listProps}
                markets={undefined}
                isError
                refetch={() => calls.push('refetch')}
                fetchNextPage={() => calls.push('next')}
            />
        </div>
    );
    await expect(c.getByText('Couldn’t load markets')).toBeVisible();
    await c.getByRole('button', { name: 'Retry' }).click();
    expect(calls).toEqual(['refetch']);
});

test('PerpsMarketList retries a failed next page with fetchNextPage', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketList
                {...listProps}
                markets={MARKETS.slice(0, 3)}
                hasNextPage
                isError
                refetch={() => calls.push('refetch')}
                fetchNextPage={() => calls.push('next')}
            />
        </div>
    );
    await expect(c.getByText('BTC')).toBeVisible();
    await c.getByRole('button', { name: 'Retry' }).click();
    expect(calls).toEqual(['next']);
});
