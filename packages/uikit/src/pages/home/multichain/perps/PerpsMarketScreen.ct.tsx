import type { Page } from 'playwright-core';

import { expect, screenshot, screenshotEachMode, test } from '../../../../../playwright/test';
import {
    PERPS_ACCOUNTS,
    PERPS_MARKETS,
    perpsTicker
} from '../../../../../playwright/perpsFixtures';
import {
    mockHermes,
    mockPerpsAccount,
    mockPerpsCandles,
    mockPerpsImages,
    mockPerpsMarketDetails
} from '../../../../../playwright/perpsMocks';
import { PerpsMarketScreen } from './PerpsMarketScreen';

// Edge cases the screenshot suite targets:
//   - a loaded market with a live price, the server's About and all three
//     Info rows in the desktop column, Long / Short sticky at its end.
//   - the mobile page with a long name, no funding rate and the placeholder
//     About, Long / Short fixed to the bottom of the viewport.
//   - loading masks the header, price and change, and shows the Info labels
//     with a bar for each value; error and Market not found replace the page
//     under a bare back button.
//   - while an active account's positions load, `Your position` shows as a
//     skeleton above Info; without an account it does not show at all.

const hooksConfig = { deviceSession: true };
const { btc, gold } = PERPS_MARKETS;
const BTC_LIVE = '98206.85';

const setup =
    (details: Parameters<typeof mockPerpsMarketDetails>[1], prices: Record<string, string> = {}) =>
    async (page: Page) => {
        await mockPerpsImages(page);
        await mockPerpsMarketDetails(page, details);
        await mockPerpsCandles(page, 'unavailable');
        await mockPerpsAccount(page, 'pending');
        await mockHermes(page, prices);
    };

screenshot(
    'PerpsMarketScreen loaded',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    'desktop',
    {
        setupPage: setup(
            {
                market: btc,
                about: 'Bitcoin is the first decentralised cryptocurrency, launched in 2009.'
            },
            { [perpsTicker(btc)]: BTC_LIVE }
        ),
        hooksConfig,
        interact: async component => {
            await expect(component.getByText(/98,206\.85/)).toBeVisible();
        }
    }
);

screenshot(
    'PerpsMarketScreen mobile long name placeholder about',
    () => <PerpsMarketScreen compact={false} marketId={PERPS_MARKETS.pepe.marketId} />,
    'mobile',
    {
        setupPage: setup({ market: { ...PERPS_MARKETS.pepe, name: gold.name } }),
        hooksConfig,
        interact: async component => {
            await expect(component.getByText(/Trade PEPE price movements/)).toBeVisible();
        }
    }
);

screenshot(
    'PerpsMarketScreen loading',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    'desktop',
    { setupPage: setup('pending'), hooksConfig }
);

const setupPositionsLoading = async (page: Page) => {
    await mockPerpsImages(page);
    await mockPerpsMarketDetails(page, 'pending');
    await mockPerpsCandles(page, 'unavailable');
    await mockPerpsAccount(page, PERPS_ACCOUNTS.active);
    await page.route(/\/tk-perps\/public-api\/v1\/portfolio/, () => undefined);
    await mockHermes(page);
};

screenshot(
    'PerpsMarketScreen loading with positions on their way',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    'desktop',
    {
        setupPage: setupPositionsLoading,
        hooksConfig,
        interact: async component => {
            await expect(component.getByText('Your position')).toBeVisible();
        }
    }
);

test('PerpsMarketScreen loading shows the Info labels and no position without an account', async ({
    mount,
    page
}) => {
    await setup('pending')(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByText('Open Interest')).toBeVisible();
    await expect(c.getByText('Funding')).toBeVisible();
    await expect(c.getByText('Your position')).toHaveCount(0);
});

test('PerpsMarketScreen loading shows the position labels while positions load', async ({
    mount,
    page
}) => {
    await setupPositionsLoading(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByText('Your position')).toBeVisible();
    await expect(c.getByText('Entry price')).toBeVisible();
    await expect(c.getByText('Set Auto Close')).toBeVisible();
});

screenshot(
    'PerpsMarketScreen failed',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    'desktop',
    {
        setupPage: setup('error'),
        hooksConfig,
        interact: async component => {
            await expect(component.getByRole('button', { name: 'Retry' })).toBeVisible();
        }
    }
);

screenshot(
    'PerpsMarketScreen not found',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    'desktop',
    {
        setupPage: setup({ notFound: btc }),
        hooksConfig,
        interact: async component => {
            await expect(component.getByText('Market not found')).toBeVisible();
        }
    }
);

test('PerpsMarketScreen prefers the live price to the snapshot', async ({ mount, page }) => {
    await setup({ market: btc }, { [perpsTicker(btc)]: BTC_LIVE })(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByText(/98,206\.85/)).toBeVisible();
    await expect(c.getByText(/97,234\.50/)).toHaveCount(0);
});

test('PerpsMarketScreen shows the snapshot price until Hermes answers', async ({ mount, page }) => {
    await setup({ market: btc })(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByText(/97,234\.50/)).toBeVisible();
    await expect(c.getByText('+2.41%')).toBeVisible();
});

test('PerpsMarketScreen shows the market name, Info and Long / Short', async ({ mount, page }) => {
    await setup({ market: btc })(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByText('Bitcoin')).toBeVisible();
    await expect(c.getByText('Perpetual')).toBeVisible();
    await expect(c.getByText('Open Interest')).toBeVisible();
    await expect(c.getByRole('button', { name: 'Long' })).toBeVisible();
    await expect(c.getByRole('button', { name: 'Short' })).toBeVisible();
});

test('PerpsMarketScreen retries a failed load', async ({ mount, page }) => {
    await setup('error')(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    await expect(c.getByRole('button', { name: 'Retry' })).toBeVisible();

    await mockPerpsMarketDetails(page, { market: btc });
    await c.getByRole('button', { name: 'Retry' }).click();

    await expect(c.getByText('Bitcoin')).toBeVisible();
});

// The chart over the whole window, desktop only:
//   - opened from the button beside the chart type switch: top bar, the last
//     bar's O H L C, candles with the time axis, Long / Short in the bottom bar.
//   - Esc and the exit button both return to the page.

const FULLSCREEN_BARS = Array.from({ length: 120 }, (_, i) => {
    const close = 66000 + Math.round(Math.sin(i / 5) * 500) + i * 4;
    return [close - 30, close + 45, close - 60, close, 1 + (i % 6)] as [
        number,
        number,
        number,
        number,
        number
    ];
});

const setupFullscreen = async (page: Page) => {
    // No live price: it would stretch the last mocked bar up to the market's own level.
    await setup({ market: btc })(page);
    await mockPerpsCandles(page, FULLSCREEN_BARS);
};

screenshotEachMode(
    'PerpsMarketScreen chart full screen',
    () => <PerpsMarketScreen compact marketId={btc.marketId} />,
    ['desktop'],
    {
        target: 'dialog',
        setupPage: setupFullscreen,
        hooksConfig,
        interact: async (component, page) => {
            await component.getByRole('button', { name: 'Full screen' }).click();
            await expect(page.getByRole('dialog').locator('.recharts-wrapper')).toBeVisible();
        }
    }
);

test('PerpsMarketScreen chart full screen opens and leaves by Esc and by its button', async ({
    mount,
    page
}) => {
    await setupFullscreen(page);
    const c = await mount(<PerpsMarketScreen compact marketId={btc.marketId} />, {
        hooksConfig
    });
    const dialog = page.getByRole('dialog', { name: 'Bitcoin' });

    await c.getByRole('button', { name: 'Full screen' }).click();
    await expect(dialog.getByText('Esc — exit full screen')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await c.getByRole('button', { name: 'Full screen' }).click();
    await dialog.getByRole('button', { name: 'Exit full screen' }).click();
    await expect(dialog).toHaveCount(0);
});
