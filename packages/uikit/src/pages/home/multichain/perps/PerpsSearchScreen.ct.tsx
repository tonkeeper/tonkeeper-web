import type { Locator, Page } from 'playwright-core';

import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    PERPS_MARKET_LIST,
    PERPS_MARKETS,
    perpsMarkPrices
} from '../../../../../playwright/perpsFixtures';
import {
    mockHermes,
    mockPerpsCatalog,
    mockPerpsImages
} from '../../../../../playwright/perpsMocks';
import { PerpsSearchScreen } from './PerpsSearchScreen';

// Edge cases the screenshot suite targets:
//   - All shows the `All assets` title; a category shows its own name.
//   - a query with no match reads Not Found with the query quoted; an empty
//     category reads the no-markets line instead.
//   - a failed load replaces the list with the centred error and Retry.
//   - the floating sort pill sits over the list bottom, and hides with the
//     list on the empty and error states.

const hooksConfig = { deviceSession: true };

const catalog = (answer: Parameters<typeof mockPerpsCatalog>[1]) => async (page: Page) => {
    await mockPerpsImages(page);
    await mockPerpsCatalog(page, answer);
    await mockHermes(page, perpsMarkPrices(PERPS_MARKET_LIST));
};

/** Stocks hold only gold here; any query other than `btc` finds nothing. */
const byQuery = (query: URLSearchParams) => {
    if (query.get('filter') === 'stocks') return { markets: [PERPS_MARKETS.gold] };
    const q = query.get('q');
    if (q === 'btc') return { markets: [PERPS_MARKETS.btc] };
    if (q) return { markets: [] };
    return { markets: PERPS_MARKET_LIST };
};

const search = async (component: Locator, text: string) => {
    await component.getByPlaceholder('Search by ticker or name').fill(text);
};

screenshot('PerpsSearchScreen all assets', () => <PerpsSearchScreen compact={false} />, 'desktop', {
    setupPage: catalog(byQuery),
    hooksConfig,
    interact: async component => {
        await expect(component.getByText('1000BONK')).toBeVisible();
    }
});

screenshot('PerpsSearchScreen category', () => <PerpsSearchScreen compact />, 'mobile', {
    setupPage: catalog(byQuery),
    hooksConfig,
    interact: async component => {
        await component.getByRole('button', { name: 'Stocks' }).click();
        await expect(component.getByText('XAU')).toBeVisible();
        await expect(component.getByText('BTC')).toHaveCount(0);
    }
});

screenshot('PerpsSearchScreen not found', () => <PerpsSearchScreen compact={false} />, 'desktop', {
    setupPage: catalog(byQuery),
    hooksConfig,
    interact: async component => {
        await search(component, 'zzz');
        await expect(component.getByText('Not Found')).toBeVisible();
    }
});

screenshot(
    'PerpsSearchScreen empty category',
    () => <PerpsSearchScreen compact={false} />,
    'desktop',
    {
        setupPage: catalog({ markets: [] }),
        hooksConfig,
        interact: async component => {
            await expect(component.getByText('No markets found.')).toBeVisible();
        }
    }
);

screenshot('PerpsSearchScreen failed', () => <PerpsSearchScreen compact={false} />, 'desktop', {
    setupPage: catalog('error'),
    hooksConfig,
    interact: async component => {
        await expect(component.getByRole('button', { name: 'Retry' })).toBeVisible();
    }
});

screenshot('PerpsSearchScreen loading', () => <PerpsSearchScreen compact={false} />, 'desktop', {
    setupPage: catalog('pending'),
    hooksConfig
});

test('PerpsSearchScreen sends the query and shows its result', async ({ mount, page }) => {
    const queries: (string | null)[] = [];
    await catalog(query => {
        queries.push(query.get('q'));
        return byQuery(query);
    })(page);
    const c = await mount(<PerpsSearchScreen compact={false} />, { hooksConfig });
    await expect(c.getByText('ETH')).toBeVisible();

    await search(c, 'btc');

    await expect(c.getByText('ETH')).toHaveCount(0);
    await expect(c.getByText('BTC')).toBeVisible();
    expect(queries).toContain('btc');
});

test('PerpsSearchScreen quotes the query on Not Found', async ({ mount, page }) => {
    await catalog(byQuery)(page);
    const c = await mount(<PerpsSearchScreen compact={false} />, { hooksConfig });
    await search(c, 'zzz');
    await expect(c.getByText('There were no results for ‘zzz’.')).toBeVisible();
});

test('PerpsSearchScreen filters by category and titles the list', async ({ mount, page }) => {
    const filters: (string | null)[] = [];
    await catalog(query => {
        filters.push(query.get('filter'));
        return byQuery(query);
    })(page);
    const c = await mount(<PerpsSearchScreen compact={false} />, { hooksConfig });
    await expect(c.getByText('All assets')).toBeVisible();

    await c.getByRole('button', { name: 'Stocks' }).click();

    await expect(c.getByText('XAU')).toBeVisible();
    await expect(c.getByText('All assets')).toHaveCount(0);
    expect(filters[0]).toBeNull();
    expect(filters).toContain('stocks');
});

test('PerpsSearchScreen retries a failed load', async ({ mount, page }) => {
    let fail = true;
    await catalog(() => (fail ? 'error' : { markets: PERPS_MARKET_LIST }))(page);
    const c = await mount(<PerpsSearchScreen compact={false} />, { hooksConfig });
    await expect(c.getByRole('button', { name: 'Retry' })).toBeVisible();

    fail = false;
    await c.getByRole('button', { name: 'Retry' }).click();

    await expect(c.getByText('BTC')).toBeVisible();
});
