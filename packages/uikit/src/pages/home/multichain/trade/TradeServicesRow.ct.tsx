import { expect, screenshot, test } from '../../../../../playwright/test';
import { TradeServicesRow } from './TradeServicesRow';

// Edge cases the screenshot suite targets:
//   - four cards spread across the column when the account has Perps.
//   - three cards without Perps, still spread edge to edge.

const WRAP = 'w-[390px] bg-backgroundPage px-4 py-2';
const noop = () => {};

screenshot('TradeServicesRow with Perps', () => (
    <div className={WRAP}>
        <TradeServicesRow onOpenCategory={noop} onOpenPerps={noop} />
    </div>
));

screenshot('TradeServicesRow without Perps', () => (
    <div className={WRAP}>
        <TradeServicesRow onOpenCategory={noop} />
    </div>
));

test('TradeServicesRow opens a category or Perps', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <TradeServicesRow
                onOpenCategory={category => calls.push(category)}
                onOpenPerps={() => calls.push('perps')}
            />
        </div>
    );
    await c.getByRole('button', { name: 'Tokens' }).click();
    await c.getByRole('button', { name: 'Perps' }).click();
    await c.getByRole('button', { name: 'Stocks' }).click();
    await c.getByRole('button', { name: 'ETFs' }).click();
    expect(calls).toEqual(['tokens', 'perps', 'stocks', 'etfs']);
});

test('TradeServicesRow leaves out Perps without the handler', async ({ mount }) => {
    const c = await mount(
        <div className={WRAP}>
            <TradeServicesRow onOpenCategory={noop} />
        </div>
    );
    await expect(c.getByRole('button')).toHaveCount(3);
});
