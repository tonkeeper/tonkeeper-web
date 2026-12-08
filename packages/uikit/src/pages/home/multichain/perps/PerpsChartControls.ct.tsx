import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsChartControls } from './PerpsChartControls';

// Edge cases the screenshot suite targets:
//   - the default 5M and candles selection.
//   - a column too narrow for every timeframe scrolls the row and fades its
//     right end; the fade is gone once the row is scrolled to its end.
//   - line selected in the chart type switch.
//   - the full screen button beside the switch, with its hint on hover.

const noop = () => {};
const props = { onTimeframeChange: noop, onChartTypeChange: noop };

screenshot('PerpsChartControls default', () => (
    <div className="w-[600px] bg-backgroundPage">
        <PerpsChartControls {...props} timeframe="m5" chartType="candles" />
    </div>
));

screenshot('PerpsChartControls narrow with fade', () => (
    <div className="w-[390px] bg-backgroundPage">
        <PerpsChartControls {...props} timeframe="h4" chartType="line" />
    </div>
));

screenshot(
    'PerpsChartControls narrow scrolled to the end',
    () => (
        <div className="w-[390px] bg-backgroundPage">
            <PerpsChartControls {...props} timeframe="d1" chartType="candles" />
        </div>
    ),
    'desktop',
    {
        interact: async component => {
            await component
                .getByRole('button', { name: '1D', exact: true })
                .scrollIntoViewIfNeeded();
        }
    }
);

test('PerpsChartControls reports the picked timeframe and chart type', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className="w-[600px] bg-backgroundPage">
            <PerpsChartControls
                timeframe="m5"
                chartType="candles"
                onTimeframeChange={value => calls.push(value)}
                onChartTypeChange={value => calls.push(value)}
            />
        </div>
    );
    await expect(c.getByRole('button', { name: '5M', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true'
    );
    await c.getByRole('button', { name: '1H', exact: true }).click();
    await c.getByRole('button', { name: 'Line', exact: true }).click();
    expect(calls).toEqual(['h1', 'line']);
});

screenshot(
    'PerpsChartControls full screen button with its hint',
    () => (
        <div className="w-[600px] bg-backgroundPage pt-12">
            <PerpsChartControls
                {...props}
                timeframe="h1"
                chartType="candles"
                fullscreen={false}
                onFullscreenChange={noop}
            />
        </div>
    ),
    'desktop',
    {
        interact: async component => {
            await component.getByRole('button', { name: 'Full screen' }).hover();
            await expect(component.getByRole('tooltip')).toBeVisible();
        }
    }
);
