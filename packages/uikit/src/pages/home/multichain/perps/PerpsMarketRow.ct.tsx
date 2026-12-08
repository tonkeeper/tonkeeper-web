import { expect, screenshot, test } from '../../../../../playwright/test';
import { PERPS_MARKETS, perpsMarketSummary } from '../../../../../playwright/perpsFixtures';
import { mockPerpsImages } from '../../../../../playwright/perpsMocks';
import { PerpsMarketRow } from './PerpsMarketRow';

// Edge cases the screenshot suite targets:
//   - a five-digit price with grouping, a sub-cent price with six decimals.
//   - a long ticker beside a three-digit leverage tag; a trillion-dollar
//     volume shortened.
//   - rise, fall and a flat 0.00% in their colours.
//   - a market without price, change or volume keeps the row height.
//   - an icon that fails to load shows the placeholder glyph.

const WRAP = 'w-[390px] bg-backgroundContent';
const setupPage = mockPerpsImages;

screenshot(
    'PerpsMarketRow large price rising',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.btc)} />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'PerpsMarketRow tiny price falling',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.pepe)} />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'PerpsMarketRow long ticker 100x trillion volume',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.bonk)} />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'PerpsMarketRow flat change',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.sol)} />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'PerpsMarketRow without metrics',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow
                market={{
                    ...perpsMarketSummary(PERPS_MARKETS.eth),
                    price: undefined,
                    change24hPercent: undefined,
                    volume24h: undefined
                }}
            />
        </div>
    ),
    'desktop',
    { setupPage }
);

screenshot(
    'PerpsMarketRow broken icon',
    () => (
        <div className={WRAP}>
            <PerpsMarketRow
                market={{
                    ...perpsMarketSummary(PERPS_MARKETS.sol),
                    image: 'https://assets.tonkeeper.test/perps/missing.png'
                }}
            />
        </div>
    ),
    'desktop',
    {
        setupPage: async page => {
            await page.route('https://assets.tonkeeper.test/perps/missing.png', route =>
                route.fulfill({ status: 404 })
            );
        },
        interact: async component => {
            await expect(component.getByTestId('token-image-placeholder')).toBeVisible();
        }
    }
);

test('PerpsMarketRow falls back to the placeholder glyph', async ({ mount, page }) => {
    await page.route('https://assets.tonkeeper.test/perps/missing.png', route =>
        route.fulfill({ status: 404 })
    );
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketRow
                market={{
                    ...perpsMarketSummary(PERPS_MARKETS.sol),
                    image: 'https://assets.tonkeeper.test/perps/missing.png'
                }}
            />
        </div>
    );
    await expect(c.getByTestId('token-image-placeholder')).toBeVisible();
});

test('PerpsMarketRow shows the live mark price over the snapshot', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.btc)} markPrice="98001.25" />
        </div>
    );
    await expect(c.getByText(/98,001\.25/)).toBeVisible();
    await expect(c.getByText(/97,234\.50/)).toHaveCount(0);
});

test('PerpsMarketRow shows the max leverage and volume', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketRow market={perpsMarketSummary(PERPS_MARKETS.bonk)} />
        </div>
    );
    await expect(c.getByText('100x')).toBeVisible();
    await expect(c.getByText(/1\.23T vol/)).toBeVisible();
});

test('PerpsMarketRow reports a click', async ({ mount }) => {
    let clicks = 0;
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketRow
                market={perpsMarketSummary(PERPS_MARKETS.eth)}
                onClick={() => clicks++}
            />
        </div>
    );
    await c.getByText('ETH').click();
    expect(clicks).toBe(1);
});
