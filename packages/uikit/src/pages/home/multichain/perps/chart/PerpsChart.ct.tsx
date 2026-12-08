import type { Locator, Page } from 'playwright-core';

import { mockPerpsCandles, PerpsCandlesAnswer } from '../../../../../../playwright/perpsMocks';
import { expect, screenshot, test } from '../../../../../../playwright/test';
import { PerpsChartHarness } from './PerpsChartHarness';

// Edge cases the screenshot suite targets:
//   - candles: rising and falling bars over volume, the last price marked in the axis.
//   - the crosshair on a bar: dashed lines, the price tag, and the readout above.
//   - line: the closes with the fill, time labels under it; red when the window falls.
//   - one bar, and a flat market where every price is the same.
//   - more bars than fit: only the latest are drawn.
//   - loading, no data for the market, and a failed read with Retry.
//   - the last bar follows the live price.
//   - a position's entry, liquidation, take profit and stop loss levels: a
//     line each, named with its price in one tag at the left; a level beyond
//     the bars pins its tag to the nearer edge with an arrow, the farthest
//     outermost; tags of close levels move apart.

const bars = (closes: number[]): PerpsCandlesAnswer =>
    closes.map((close, index) => {
        const open = index === 0 ? close - 40 : closes[index - 1];
        return [
            open,
            Math.max(open, close) + 35,
            Math.min(open, close) - 30,
            close,
            1 + (index % 5)
        ];
    });

const RISING = bars([66010, 66090, 66040, 66180, 66300, 66260, 66410, 66520, 66480, 66640]);
const FALLING = bars([66640, 66520, 66580, 66400, 66300, 66340, 66180, 66090, 66120, 66010]);
const FLAT: PerpsCandlesAnswer = Array.from({ length: 6 }, () => [1, 1, 1, 1, 0]);
const MANY = bars(Array.from({ length: 120 }, (_, i) => 66000 + Math.round(Math.sin(i / 4) * 400)));

const candles = (answer: PerpsCandlesAnswer) => (page: Page) => mockPerpsCandles(page, answer);

const hoverMiddle = async (component: Locator, page: Page) => {
    const box = await component.locator('.recharts-wrapper').boundingBox();
    if (!box) throw new Error('the chart did not render');
    await page.mouse.move(box.x + (box.width - 85) / 2, box.y + box.height / 2);
};

screenshot('PerpsChart candles rising', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(RISING)
});

screenshot('PerpsChart candles falling', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(FALLING)
});

screenshot('PerpsChart candles crosshair', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(RISING),
    interact: hoverMiddle
});

screenshot('PerpsChart line rising', () => <PerpsChartHarness chartType="line" />, 'mobile', {
    setupPage: candles(RISING)
});

screenshot('PerpsChart line falling', () => <PerpsChartHarness chartType="line" />, 'mobile', {
    setupPage: candles(FALLING)
});

screenshot('PerpsChart line crosshair', () => <PerpsChartHarness chartType="line" />, 'mobile', {
    setupPage: candles(RISING),
    interact: hoverMiddle
});

const LEVELS = [
    { tone: 'entry', price: 66200, label: 'Entry' },
    { tone: 'liquidation', price: 65900, label: 'Liq' },
    { tone: 'takeProfit', price: 66560, label: 'TP' },
    { tone: 'stopLoss', price: 66050, label: 'SL' }
] as const;

screenshot('PerpsChart position levels', () => <PerpsChartHarness markers={LEVELS} />, 'mobile', {
    setupPage: candles(RISING)
});

screenshot(
    'PerpsChart position levels on the line',
    () => <PerpsChartHarness chartType="line" markers={LEVELS} />,
    'mobile',
    { setupPage: candles(RISING) }
);

screenshot(
    'PerpsChart levels beyond the bars pin to the edges',
    () => (
        <PerpsChartHarness
            markers={[
                LEVELS[0],
                { tone: 'takeProfit', price: 72000, label: 'TP' },
                { tone: 'stopLoss', price: 61000, label: 'SL' },
                { tone: 'liquidation', price: 33000, label: 'Liq' }
            ]}
        />
    ),
    'mobile',
    { setupPage: candles(RISING) }
);

screenshot(
    'PerpsChart close levels keep their tags apart',
    () => (
        <PerpsChartHarness
            markers={[
                { tone: 'entry', price: 66200, label: 'Entry' },
                { tone: 'stopLoss', price: 66190, label: 'SL' },
                { tone: 'takeProfit', price: 66210, label: 'TP' }
            ]}
        />
    ),
    'mobile',
    { setupPage: candles(RISING) }
);

test('PerpsChart names each level with its price', async ({ mount, page }) => {
    await mockPerpsCandles(page, RISING);
    const component = await mount(<PerpsChartHarness markers={LEVELS} />);
    await expect(component.getByText('ENTRY 66,200.00')).toBeVisible();
    await expect(component.getByText('LIQ 65,900.00')).toBeVisible();
    await expect(component.getByText('TP 66,560.00')).toBeVisible();
    await expect(component.getByText('SL 66,050.00')).toBeVisible();
});

screenshot('PerpsChart one bar', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(bars([66010]))
});

screenshot('PerpsChart flat market', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(FLAT)
});

screenshot('PerpsChart more bars than fit', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles(MANY)
});

screenshot('PerpsChart no data', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles('unavailable')
});

screenshot('PerpsChart failed', () => <PerpsChartHarness />, 'mobile', {
    setupPage: candles('failed')
});

screenshot('PerpsChart loading', () => <PerpsChartHarness />, 'mobile', {
    setupPage: async page => {
        await page.route(/\/kandelabr\//, () => undefined);
    }
});

test('PerpsChart shows the bar under the pointer and clears it on leave', async ({
    mount,
    page
}) => {
    await mockPerpsCandles(page, RISING);
    const component = await mount(<PerpsChartHarness />);
    const readout = component.getByTestId('perps-chart-readout');

    await hoverMiddle(component, page);
    await expect(readout.getByText('Open')).toBeVisible();
    await expect(readout.getByText('High')).toBeVisible();

    await page.mouse.move(0, 0);
    await expect(readout.getByText('Open')).toHaveCount(0);
});

test('PerpsChart moves the last bar with the live price', async ({ mount, page }) => {
    await mockPerpsCandles(page, RISING);
    const component = await mount(<PerpsChartHarness livePrice="66700" />);
    await expect(component.getByText('66,700.00')).toBeVisible();
});

test('PerpsChart retries a failed read', async ({ mount, page }) => {
    await mockPerpsCandles(page, 'failed');
    const component = await mount(<PerpsChartHarness />);
    await expect(component.getByText('Couldn’t load chart')).toBeVisible();

    await page.unroute(/\/kandelabr\/public-api\/v1\/candles\/batch/);
    await mockPerpsCandles(page, RISING);
    await component.getByRole('button', { name: 'Retry' }).click();
    await expect(component.locator('.recharts-wrapper')).toBeVisible();
});
