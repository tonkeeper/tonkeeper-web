import type { Locator, Page } from 'playwright-core';

import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    PERPS_ACCOUNTS,
    PERPS_MARKET_LIST,
    perpsMarkPrices
} from '../../../../../playwright/perpsFixtures';
import {
    mockHermes,
    mockPerpsAccount,
    mockPerpsCatalog,
    mockPerpsImages
} from '../../../../../playwright/perpsMocks';
import { PerpsHomeScreen } from './PerpsHomeScreen';
import { PerpsLocationStory } from './PerpsLocationStory';

// Edge cases the screenshot suite targets:
//   - resolving: account and markets both pending, everything masked.
//   - an inactive account reads $0.00 and pins Deposit to the bottom; an
//     active one shows its funds and no pinned button.
//   - a failed catalog leaves the balance and shows the retry row.
//   - the desktop column and the compact mobile one.

const hooksConfig = { deviceSession: true };

const setup =
    (
        account: Parameters<typeof mockPerpsAccount>[1],
        catalog: Parameters<typeof mockPerpsCatalog>[1]
    ) =>
    async (page: Page) => {
        await mockPerpsImages(page);
        await mockPerpsAccount(page, account);
        await mockPerpsCatalog(page, catalog);
        await mockHermes(page, perpsMarkPrices(PERPS_MARKET_LIST));
    };

const loaded = { markets: PERPS_MARKET_LIST };

const waitForMarkets = async (component: Locator) => {
    await expect(component.getByText('1000BONK')).toBeVisible();
};

screenshot('PerpsHomeScreen resolving', () => <PerpsHomeScreen compact={false} />, 'desktop', {
    setupPage: setup('pending', 'pending'),
    hooksConfig
});

screenshot('PerpsHomeScreen inactive', () => <PerpsHomeScreen compact={false} />, 'desktop', {
    setupPage: setup(PERPS_ACCOUNTS.inactive, loaded),
    hooksConfig,
    interact: waitForMarkets
});

screenshot('PerpsHomeScreen active', () => <PerpsHomeScreen compact={false} />, 'desktop', {
    setupPage: setup(PERPS_ACCOUNTS.active, loaded),
    hooksConfig,
    interact: async component => {
        await waitForMarkets(component);
        await expect(component.getByText(/1,250\.75/)).toBeVisible();
    }
});

screenshot('PerpsHomeScreen inactive compact', () => <PerpsHomeScreen compact />, 'mobile', {
    setupPage: setup(PERPS_ACCOUNTS.unbound, loaded),
    hooksConfig,
    interact: waitForMarkets
});

screenshot('PerpsHomeScreen markets failed', () => <PerpsHomeScreen compact={false} />, 'desktop', {
    setupPage: setup(PERPS_ACCOUNTS.active, 'error'),
    hooksConfig,
    interact: async component => {
        await expect(component.getByText('Couldn’t load markets')).toBeVisible();
    }
});

test('PerpsHomeScreen pins Deposit only until the account is active', async ({ mount, page }) => {
    await setup(PERPS_ACCOUNTS.inactive, loaded)(page);
    const c = await mount(<PerpsHomeScreen compact={false} />, { hooksConfig });
    await expect(c.getByRole('button', { name: 'Deposit' })).toHaveCount(2);
});

test('PerpsHomeScreen active account has no pinned Deposit', async ({ mount, page }) => {
    await setup(PERPS_ACCOUNTS.active, loaded)(page);
    const c = await mount(<PerpsHomeScreen compact={false} />, { hooksConfig });
    await expect(c.getByRole('button', { name: 'Withdraw' })).toBeVisible();
    await expect(c.getByRole('button', { name: 'Deposit' })).toHaveCount(1);
});

test('PerpsHomeScreen asks the catalog again in the picked sort', async ({ mount, page }) => {
    const sorts: (string | null)[] = [];
    await setup(PERPS_ACCOUNTS.active, query => {
        sorts.push(query.get('sort'));
        return loaded;
    })(page);
    const c = await mount(<PerpsHomeScreen compact={false} />, { hooksConfig });
    await waitForMarkets(c);

    await c.getByRole('button', { name: /Volume/ }).click();
    await c.getByText('Open Interest').click();

    await expect.poll(() => sorts).toEqual(['volume_24h', 'open_interest_usd']);
});

test('PerpsHomeScreen search icon opens Explore Perps', async ({ mount, page }) => {
    await setup(PERPS_ACCOUNTS.active, loaded)(page);
    const c = await mount(
        <PerpsLocationStory>
            <PerpsHomeScreen compact={false} />
        </PerpsLocationStory>,
        { hooksConfig }
    );
    await c.getByRole('button', { name: 'Search' }).click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps/search');
});
