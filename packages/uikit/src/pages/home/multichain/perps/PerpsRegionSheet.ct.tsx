import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsRegionSheet } from './PerpsRegionSheet';

const noop = () => {};

screenshotEachMode(
    'PerpsRegionSheet',
    () => <PerpsRegionSheet isOpen onClose={noop} />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

test('PerpsRegionSheet tells a VPN user what to do and closes on Got it', async ({
    mount,
    page
}) => {
    let closed = 0;
    await mount(<PerpsRegionSheet isOpen onClose={() => (closed += 1)} />);
    await expect(page.getByText('Perps aren’t available in your region')).toBeVisible();
    await expect(
        page.getByText(
            'Deposits and trading are turned off for your location. If you use a VPN, switch it off and reopen Keeper.'
        )
    ).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();
    expect(closed).toBe(1);
});
