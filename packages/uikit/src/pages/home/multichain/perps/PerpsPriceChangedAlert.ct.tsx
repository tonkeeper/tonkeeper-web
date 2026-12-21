import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsPriceChangedAlertStory } from './PerpsFundingSheetsStory';

screenshotEachMode(
    'PerpsPriceChangedAlert',
    () => <PerpsPriceChangedAlertStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

test('PerpsPriceChangedAlert names both amounts and pays only on accept', async ({
    mount,
    page
}) => {
    let accepted = 0;
    let closed = 0;
    await mount(
        <PerpsPriceChangedAlertStory
            onAccept={() => (accepted += 1)}
            onClose={() => (closed += 1)}
        />
    );
    await expect(page.getByText('Price changed')).toBeVisible();
    await expect(page.getByText(/\$98\.10 instead of \$99\.83/)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect([accepted, closed]).toEqual([0, 1]);
    await page.getByRole('button', { name: 'Deposit at new price' }).click();
    expect(accepted).toBe(1);
});
