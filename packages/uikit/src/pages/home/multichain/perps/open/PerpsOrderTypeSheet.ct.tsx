import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsOrderTypeSheetStory } from './PerpsOrderTypeSheetStory';

// Edge cases the screenshot suite targets:
//   - Market picked, and Limit picked: the check mark moves.

screenshotEachMode(
    'PerpsOrderTypeSheet market',
    () => <PerpsOrderTypeSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsOrderTypeSheet limit',
    () => <PerpsOrderTypeSheetStory orderType="limit" />,
    ['mobile'],
    {
        target: 'dialog'
    }
);

test('PerpsOrderTypeSheet marks the current type and reports the one picked', async ({
    mount,
    page
}) => {
    await mount(<PerpsOrderTypeSheetStory />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('radio', { name: /^Market/ })).toBeChecked();
    await dialog.getByRole('radio', { name: /^Limit/ }).click();
    await expect(page.getByTestId('order-type-story')).toHaveAttribute('data-picked', 'limit');
});
