import type { Page } from 'playwright-core';

import { expect, screenshot, test } from '../../../../../playwright/test';
import { PERPS_ACCOUNTS } from '../../../../../playwright/perpsFixtures';
import { mockPerpsAccount } from '../../../../../playwright/perpsMocks';
import { PerpsLocationStory } from '../perps/PerpsLocationStory';
import { MultichainAssetPerpPosition } from './MultichainAssetPerpPosition';

// Edge cases the screenshot suite targets:
//   - the banner: perps glyph on the accent tint, the asset in the title, the
//     NEW tag, the max leverage caption and the chevron.
//   - without a known max leverage the caption line is dropped.
//   - a long ticker truncates before the tag.
//   - while the Perps account resolves the row is the position skeleton.

const WRAP = 'w-[390px] bg-backgroundPage';
const BTC = { marketId: 1, maxLeverage: 50 };

const account = (answer: Parameters<typeof mockPerpsAccount>[1]) => async (page: Page) => {
    await mockPerpsAccount(page, answer);
};

screenshot(
    'MultichainAssetPerpPosition banner',
    () => (
        <div className={WRAP}>
            <MultichainAssetPerpPosition symbol="GRAM" market={{ marketId: 3, maxLeverage: 20 }} />
        </div>
    ),
    'desktop',
    {
        setupPage: account(PERPS_ACCOUNTS.unbound),
        interact: async component => {
            await expect(component.getByText('Trade GRAM perps')).toBeVisible();
        }
    }
);

screenshot(
    'MultichainAssetPerpPosition without leverage',
    () => (
        <div className={WRAP}>
            <MultichainAssetPerpPosition symbol="SOL" market={{ marketId: 2 }} />
        </div>
    ),
    'desktop',
    {
        setupPage: account(PERPS_ACCOUNTS.active),
        interact: async component => {
            await expect(component.getByText('Trade SOL perps')).toBeVisible();
        }
    }
);

screenshot(
    'MultichainAssetPerpPosition long ticker',
    () => (
        <div className={WRAP}>
            <MultichainAssetPerpPosition
                symbol="SUPERLONGTOKENNAME"
                market={{ marketId: 117, maxLeverage: 100 }}
            />
        </div>
    ),
    'desktop',
    {
        setupPage: account(PERPS_ACCOUNTS.inactive),
        interact: async component => {
            await expect(component.getByText(/SUPERLONGTOKENNAME/)).toBeVisible();
        }
    }
);

screenshot(
    'MultichainAssetPerpPosition loading',
    () => (
        <div className={WRAP}>
            <MultichainAssetPerpPosition symbol="BTC" market={BTC} />
        </div>
    ),
    'desktop',
    { setupPage: account('pending') }
);

test('MultichainAssetPerpPosition shows the max leverage', async ({ mount, page }) => {
    await account(PERPS_ACCOUNTS.unbound)(page);
    const c = await mount(
        <div className={WRAP}>
            <MultichainAssetPerpPosition symbol="BTC" market={BTC} />
        </div>
    );
    await expect(c.getByText('Perp position')).toBeVisible();
    await expect(c.getByText('Trade with leverage up to 50x')).toBeVisible();
    await expect(c.getByText('NEW')).toBeVisible();
});

test('MultichainAssetPerpPosition has no banner until the account resolves', async ({
    mount,
    page
}) => {
    await account('pending')(page);
    const c = await mount(
        <div className={WRAP}>
            <MultichainAssetPerpPosition symbol="BTC" market={BTC} />
        </div>
    );
    await expect(c.getByText('Perp position')).toBeVisible();
    await expect(c.getByRole('button')).toHaveCount(0);
});

test('MultichainAssetPerpPosition opens the perp market', async ({ mount, page }) => {
    await account(PERPS_ACCOUNTS.active)(page);
    const c = await mount(
        <PerpsLocationStory>
            <div className={WRAP}>
                <MultichainAssetPerpPosition symbol="BTC" market={BTC} />
            </div>
        </PerpsLocationStory>
    );
    await c.getByRole('button', { name: /Trade BTC perps/ }).click();
    await expect(c.getByTestId('location')).toHaveText('/multichain/perps/market/1');
});
