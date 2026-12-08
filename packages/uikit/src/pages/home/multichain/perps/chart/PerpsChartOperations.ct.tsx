import type { Locator, Page } from 'playwright-core';

import { expect, screenshot, screenshotEachMode, test } from '../../../../../../playwright/test';
import {
    PerpsChartOperationsPlotStory,
    PerpsChartOperationsSheetStory,
    PerpsChartOperationTooltipStory
} from './PerpsChartOperationsStory';

// Edge cases the screenshot suite targets:
//   - markers: a green B under its bar (tail up), a red S over it (tail down),
//     a white count plate over a bar with several trades; on candles they sit
//     at the bar's low or high, on the line at the close.
//   - scrubbing onto a trade's bar: the tooltip under the point, the plot right
//     of the crosshair dimmed; on a bar near the right edge the tooltip moves
//     to the crosshair's left.
//   - the tooltip of each kind: opened (no PnL), reduced (green PnL), closed
//     (red PnL), several (a line per trade).
//   - the sheet of one trade and of several.

const PLOT_WIDTH = 390 - 85;
const BARS = 10;

/** Moves the pointer onto bar `index` of the story's ten. */
const hoverBar =
    (index: number, chartType: 'candles' | 'line') => async (component: Locator, page: Page) => {
        const box = await component.locator('.recharts-wrapper').boundingBox();
        if (!box) throw new Error('the chart did not render');
        const x =
            chartType === 'candles'
                ? ((index + 0.5) * PLOT_WIDTH) / BARS
                : (index * PLOT_WIDTH) / (BARS - 1);
        await page.mouse.move(box.x + x, box.y + box.height / 2);
    };

screenshot('PerpsChart operation markers on candles', () => <PerpsChartOperationsPlotStory />);

screenshot('PerpsChart operation markers on the line', () => (
    <PerpsChartOperationsPlotStory chartType="line" />
));

screenshot(
    'PerpsChart scrub on one operation',
    () => <PerpsChartOperationsPlotStory />,
    'desktop',
    { interact: hoverBar(4, 'candles') }
);

screenshot(
    'PerpsChart scrub on several operations near the right edge',
    () => <PerpsChartOperationsPlotStory chartType="line" />,
    'desktop',
    { interact: hoverBar(6, 'line') }
);

screenshot(
    'PerpsChart scrub without operations dims the right side',
    () => <PerpsChartOperationsPlotStory chartType="line" />,
    'desktop',
    { interact: hoverBar(3, 'line') }
);

screenshot('PerpsChart operation tooltip opened', () => (
    <PerpsChartOperationTooltipStory variant="opened" />
));

screenshot('PerpsChart operation tooltip reduced', () => (
    <PerpsChartOperationTooltipStory variant="reduced" />
));

screenshot('PerpsChart operation tooltip closed', () => (
    <PerpsChartOperationTooltipStory variant="closed" />
));

screenshot('PerpsChart operation tooltip several', () => (
    <PerpsChartOperationTooltipStory variant="several" />
));

screenshotEachMode(
    'PerpsChart operation sheet reduced',
    () => <PerpsChartOperationsSheetStory variant="reduced" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsChart operation sheet added',
    () => <PerpsChartOperationsSheetStory variant="added" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsChart operation sheet several',
    () => <PerpsChartOperationsSheetStory variant="several" />,
    ['mobile'],
    { target: 'dialog' }
);

test('PerpsChart shows the trades of the bar under the crosshair', async ({ mount, page }) => {
    const component = await mount(<PerpsChartOperationsPlotStory />);
    await hoverBar(4, 'candles')(component, page);
    await expect(component.getByText('Reduced long')).toBeVisible();
    await expect(component.getByText('Realized PnL')).toBeVisible();

    await hoverBar(6, 'candles')(component, page);
    await expect(component.getByText('2 operations')).toBeVisible();
    await expect(component.getByText('Added to long 0.0003 BTC')).toBeVisible();

    // Off the chart: the story sits in the page's corner, so (0, 0) is still on it.
    const box = await component.boundingBox();
    if (!box) throw new Error('the story did not render');
    await page.mouse.move(box.x + box.width + 100, box.y + box.height + 100);
    await expect(component.getByText('2 operations')).toHaveCount(0);
});

test('PerpsChart opens the trades of a tapped marker', async ({ mount, page }) => {
    const component = await mount(<PerpsChartOperationsPlotStory />);
    await component.getByRole('img', { name: 'Added to long, Closed long' }).click();
    // Only the sheet signs the sizes; the tooltip under the pointer does not.
    await expect(page.getByText('+0.0003 BTC')).toBeVisible();
    await expect(page.getByText('−0.0008 BTC')).toBeVisible();
});
