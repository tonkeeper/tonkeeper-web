import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsRegionBanner } from './PerpsRegionBanner';

const WRAP = 'w-[390px] bg-backgroundPage p-4';
const noop = () => {};

screenshot('PerpsRegionBanner', () => (
    <div className={WRAP}>
        <PerpsRegionBanner onLearnMore={noop} />
    </div>
));

test('PerpsRegionBanner names the restriction and opens Learn more', async ({ mount }) => {
    let opened = 0;
    const c = await mount(
        <div className={WRAP}>
            <PerpsRegionBanner onLearnMore={() => opened++} />
        </div>
    );
    await expect(c.getByText('Perps aren’t available in your region')).toBeVisible();
    await expect(
        c.getByText('You can explore markets, but deposits and trading are turned off.')
    ).toBeVisible();
    await c.getByRole('button', { name: 'Learn more' }).click();
    expect(opened).toBe(1);
});
