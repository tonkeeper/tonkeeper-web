import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsFundingDetailsSheetStory } from './PerpsFundingSheetsStory';

screenshotEachMode(
    'PerpsFundingDetailsSheet',
    () => <PerpsFundingDetailsSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

test('PerpsFundingDetailsSheet lists the rows, the notes and the no-fee line', async ({
    mount,
    page
}) => {
    await mount(<PerpsFundingDetailsSheetStory />);
    for (const text of [
        'To perps account',
        'Arrival time',
        'The minimum deposit is $10.',
        'Keeper doesn’t add any fees.'
    ]) {
        await expect(page.getByText(text)).toBeVisible();
    }
});

test('PerpsFundingDetailsSheet pays with its button unless it is off', async ({ mount, page }) => {
    let taps = 0;
    const component = await mount(<PerpsFundingDetailsSheetStory onClick={() => (taps += 1)} />);
    await page.getByRole('button', { name: 'Deposit', exact: true }).click();
    expect(taps).toBe(1);
    await component.update(<PerpsFundingDetailsSheetStory disabled onClick={() => (taps += 1)} />);
    await expect(page.getByRole('button', { name: 'Deposit', exact: true })).toBeDisabled();
});
