import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsUnknownFeeAlert } from './PerpsUnknownFeeAlert';

screenshotEachMode(
    'PerpsUnknownFeeAlert',
    () => <PerpsUnknownFeeAlert isOpen onAccept={() => {}} onClose={() => {}} />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

test('PerpsUnknownFeeAlert signs only after Deposit is tapped', async ({ mount, page }) => {
    let accepted = 0;
    let closed = 0;
    await mount(
        <PerpsUnknownFeeAlert
            isOpen
            onAccept={() => (accepted += 1)}
            onClose={() => (closed += 1)}
        />
    );
    await expect(page.getByText(/network fee cannot be calculated/)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect([accepted, closed]).toEqual([0, 1]);
    await page.getByRole('button', { name: 'Deposit', exact: true }).click();
    expect(accepted).toBe(1);
});
