import { expect, test } from '../../../../playwright/test';
import {
    BatteryShortEthLoadsHarness,
    BatteryShortHarness,
    PickedEthTurnsShortHarness
} from './RelayedSendConfirmHarness';

test('Default moves to ETH once ETH can pay and Battery cannot', async ({ mount, page }) => {
    await mount(<BatteryShortEthLoadsHarness />);
    const confirm = page.getByRole('button', { name: 'Confirm' });
    await expect(confirm).toBeDisabled();
    await page.getByText('eth-ready').dispatchEvent('click');
    await expect(page.getByText('ETH', { exact: true }).first()).toBeVisible();
    await expect(confirm).toBeEnabled();
});

test('Confirm is enabled when ETH can pay from the first render', async ({ mount, page }) => {
    await mount(<BatteryShortHarness ethInsufficient={false} />);
    await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();
});

test('A hand-picked method that stops paying gives way to the default', async ({ mount, page }) => {
    await mount(<PickedEthTurnsShortHarness />);
    const confirm = page.getByRole('button', { name: 'Confirm' });
    await expect(page.getByText('Battery', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: /73 charges/ }).click();
    await page.getByText('≈ 0.0004 ETH', { exact: true }).click();
    await expect(page.getByText('ETH', { exact: true }).first()).toBeVisible();
    await expect(confirm).toBeEnabled();
    await page.getByText('eth-short').dispatchEvent('click');
    await expect(page.getByText('ETH', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Battery', { exact: true }).first()).toBeVisible();
    await expect(confirm).toBeEnabled();
});
