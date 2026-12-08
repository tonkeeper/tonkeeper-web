import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsLeverageSheetStory } from './PerpsLeverageSheetStory';

// Edge cases the screenshot suite targets:
//   - the middle of the range: ticks on both sides of the marker.
//   - the lowest and the highest value: ticks on one side only.
//   - a market with 1x alone: the marker with no ticks.
//   - a liquidation price in its row.

screenshotEachMode(
    'PerpsLeverageSheet middle',
    () => <PerpsLeverageSheetStory withPrice />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsLeverageSheet lowest',
    () => <PerpsLeverageSheetStory leverage={1} />,
    ['mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsLeverageSheet highest',
    () => <PerpsLeverageSheetStory leverage={50} />,
    ['mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsLeverageSheet single value',
    () => <PerpsLeverageSheetStory leverage={1} maxLeverage={1} />,
    ['mobile'],
    { target: 'dialog' }
);

test('PerpsLeverageSheet moves by keys, MIN and MAX, and applies the value shown', async ({
    mount,
    page
}) => {
    await mount(<PerpsLeverageSheetStory />);
    const dialog = page.getByRole('dialog');
    const ruler = dialog.getByRole('slider', { name: 'Leverage' });
    await expect(ruler).toHaveAttribute('aria-valuenow', '27');

    await ruler.focus();
    await page.keyboard.press('ArrowRight');
    await expect(ruler).toHaveAttribute('aria-valuenow', '28');

    await dialog.getByRole('button', { name: 'MAX' }).click();
    await expect(ruler).toHaveAttribute('aria-valuenow', '50');
    await page.keyboard.press('ArrowRight');
    await expect(ruler).toHaveAttribute('aria-valuenow', '50');

    await dialog.getByRole('button', { name: 'MIN' }).click();
    await expect(dialog.getByText('1x')).toBeVisible();

    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('leverage-story')).toHaveAttribute('data-applied', '1');
});
