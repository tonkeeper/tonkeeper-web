import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsAutoCloseSheetStory } from './PerpsAutoCloseSheetStory';

// Edge cases the screenshot suite targets:
//   - empty: both placeholders and both hints.
//   - filled: a percent picked on each side, its price and the expected amounts.
//   - a take profit below the current price of a long: the error under the leg.
//   - a stop loss past the liquidation price: the error names that price.
//   - short: the sides of the price swap.

screenshotEachMode(
    'PerpsAutoCloseSheet empty',
    () => <PerpsAutoCloseSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsAutoCloseSheet filled',
    () => <PerpsAutoCloseSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('button', { name: '+10%' }).click();
            await page.getByRole('button', { name: '−25%' }).click();
        }
    }
);

screenshotEachMode(
    'PerpsAutoCloseSheet take profit on the wrong side',
    () => <PerpsAutoCloseSheetStory takeProfit="60000" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsAutoCloseSheet stop past liquidation',
    () => <PerpsAutoCloseSheetStory stopLoss="63000" liquidationPrice="63500" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsAutoCloseSheet short',
    () => <PerpsAutoCloseSheetStory side="short" />,
    ['mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('button', { name: '+50%' }).click();
            await page.getByRole('button', { name: '−10%' }).click();
        }
    }
);

test('PerpsAutoCloseSheet links the percent and the price and applies both prices', async ({
    mount,
    page
}) => {
    await mount(<PerpsAutoCloseSheetStory />);
    const dialog = page.getByRole('dialog');
    const prices = dialog.getByRole('textbox', { name: '$ Price' });

    await dialog.getByRole('button', { name: '+10%' }).click();
    await expect(prices.nth(0)).toHaveValue('66472.4');
    await expect(dialog.getByText(/Expected profit \+\$\s?2,000/)).toBeVisible();

    await prices.nth(1).fill('64818.9');
    await expect(dialog.getByRole('textbox', { name: '− Loss %' })).toHaveValue('39.99');

    await prices.nth(1).fill('70000');
    await expect(dialog.getByRole('alert')).toHaveText(
        'The Stop Loss value must be below the current price.'
    );
    await expect(dialog.getByRole('button', { name: 'Set' })).toBeDisabled();

    await prices.nth(1).fill('64818.9');
    await dialog.getByRole('button', { name: 'Set' }).click();
    await expect(page.getByTestId('auto-close-story')).toHaveAttribute(
        'data-applied',
        '66472.4/64818.9'
    );
});
