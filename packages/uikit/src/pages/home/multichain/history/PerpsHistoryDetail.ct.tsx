import type { Page } from 'playwright-core';

import { PERPS_MARKETS } from '../../../../../playwright/perpsFixtures';
import { mockPerpsImages, mockPerpsMarketDetails } from '../../../../../playwright/perpsMocks';
import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { MultichainHistoryDetail } from './MultichainHistoryDetail';
import { perpsClosedProfit, perpsOpened, perpsWithdrawal } from './perpsHistoryDetailFixture';

const noop = () => {};

const withBtcMarket = async (page: Page) => {
    await mockPerpsImages(page);
    await mockPerpsMarketDetails(page, { market: PERPS_MARKETS.btc });
};

screenshotEachMode(
    'PerpsHistoryDetail closed',
    () => <MultichainHistoryDetail activity={perpsClosedProfit} isOpen onClose={noop} />,
    ['desktop', 'mobile'],
    { target: 'dialog', setupPage: withBtcMarket }
);

screenshotEachMode(
    'PerpsHistoryDetail withdrawal',
    () => <MultichainHistoryDetail activity={perpsWithdrawal} isOpen onClose={noop} />,
    ['desktop'],
    { target: 'dialog' }
);

test('a perps row opens the perps sheet, not the transfer one', async ({ mount, page }) => {
    await mount(<MultichainHistoryDetail activity={perpsOpened} isOpen onClose={noop} />);
    await expect(page.getByText('Long opened on', { exact: false })).toBeVisible();
    await expect(page.getByText('Entry price')).toBeVisible();
    await expect(page.getByText('Network', { exact: true })).toHaveCount(0);
});

test('share replaces the sheet with the share card', async ({ mount, page }) => {
    await mount(<MultichainHistoryDetail activity={perpsClosedProfit} isOpen onClose={noop} />);
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByText('Share position')).toBeVisible();
    await expect(page.getByText('Close price')).toHaveCount(0);
});
