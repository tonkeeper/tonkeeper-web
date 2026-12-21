import { expect, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsFundingStepsSheetStory } from './PerpsFundingSheetsStory';

screenshotEachMode(
    'PerpsFundingStepsSheet',
    () => <PerpsFundingStepsSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

test('PerpsFundingStepsSheet shows every step and the help line', async ({ mount, page }) => {
    await mount(<PerpsFundingStepsSheetStory />);
    for (const label of ['Sent from your wallet', 'Crossing the network', 'Credited to perps']) {
        await expect(page.getByText(label)).toBeVisible();
    }
    await expect(page.getByText('It takes a few minutes.')).toBeVisible();
});
