import { expect, screenshot, test } from '../../../../../playwright/test';
import { PERPS_MARKETS, perpMarket } from '../../../../../playwright/perpsFixtures';
import { PerpsMarketInfo } from './PerpsMarketInfo';

// Edge cases the screenshot suite targets:
//   - volume and open interest shortened to B / M; a negative hourly funding
//     rate with its minus sign.
//   - without a funding rate the section has two rows, the last one
//     without a divider.
//   - a label's hint bubble open.
//   - loading: all three labels with their hints, a bar for each value.

const WRAP = 'w-[390px] bg-backgroundPage pt-2';

screenshot('PerpsMarketInfo with funding', () => (
    <div className={WRAP}>
        <PerpsMarketInfo market={perpMarket(PERPS_MARKETS.eth)} />
    </div>
));

screenshot('PerpsMarketInfo without funding', () => (
    <div className={WRAP}>
        <PerpsMarketInfo market={perpMarket(PERPS_MARKETS.pepe)} />
    </div>
));

screenshot('PerpsMarketInfo loading', () => (
    <div className={WRAP}>
        <PerpsMarketInfo market={undefined} />
    </div>
));

screenshot(
    'PerpsMarketInfo hint open',
    () => (
        <div className="h-[320px] w-[390px] bg-backgroundPage pt-24">
            <PerpsMarketInfo market={perpMarket(PERPS_MARKETS.btc)} />
        </div>
    ),
    'desktop',
    {
        interact: async component => {
            const trigger = component.getByRole('button', { name: 'Funding' });
            await trigger.focus();
            await trigger.press('Enter');
            await expect(component.getByRole('tooltip')).toBeVisible();
        }
    }
);

test('PerpsMarketInfo formats the market metrics', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketInfo market={perpMarket(PERPS_MARKETS.eth)} />
        </div>
    );
    await expect(c.getByText(/820\.5M/)).toBeVisible();
    await expect(c.getByText(/301\.9M/)).toBeVisible();
    await expect(c.getByText('−0.00031%')).toBeVisible();
});

test('PerpsMarketInfo hides Funding without a rate', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsMarketInfo market={perpMarket(PERPS_MARKETS.pepe)} />
        </div>
    );
    await expect(c.getByText('24h Volume')).toBeVisible();
    await expect(c.getByText('Funding')).toHaveCount(0);
});
