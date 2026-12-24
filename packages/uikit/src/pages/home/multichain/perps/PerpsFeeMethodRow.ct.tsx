import { expect, test } from '../../../../../playwright/test';
import { PerpsFeeMethodRow } from './PerpsFeeMethodRow';

test('PerpsFeeMethodRow names the method and opens the picker', async ({ mount, page }) => {
    let clicks = 0;
    await mount(<PerpsFeeMethodRow title="Battery" onClick={() => (clicks += 1)} />);
    const row = page.getByRole('button');
    await expect(row).toHaveText('Network feeBattery');
    await row.click();
    expect(clicks).toBe(1);
});

test('PerpsFeeMethodRow does not open while disabled', async ({ mount, page }) => {
    let clicks = 0;
    await mount(<PerpsFeeMethodRow title="TON" disabled onClick={() => (clicks += 1)} />);
    await expect(page.getByRole('button')).toBeDisabled();
    expect(clicks).toBe(0);
});
