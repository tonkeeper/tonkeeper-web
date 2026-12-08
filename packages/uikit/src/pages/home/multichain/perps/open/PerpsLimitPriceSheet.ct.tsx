import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsLimitPriceSheetStory } from './PerpsLimitPriceSheetStory';

// Edge cases the screenshot suite targets:
//   - empty: `$0`, `0%`, Set off.
//   - a price typed: its offset from the current price in the pill.
//   - a quick fill picked, shown as a percent after the toggle.
//   - a long above the current price: the error, Set off.
//   - a new order past the stop loss: the error, Set off.
//   - a resting order past the stop loss: the notice that it will be removed, no order type.
//   - short: the quick fills go up.

const NAME = 'Set Limit Price';

screenshotEachMode(
    'PerpsLimitPriceSheet empty',
    () => <PerpsLimitPriceSheetStory />,
    ['desktop', 'mobile'],
    {
        target: 'dialog'
    }
);

screenshotEachMode(
    'PerpsLimitPriceSheet filled',
    () => <PerpsLimitPriceSheetStory limitPrice="65993" />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitPriceSheet percent',
    () => <PerpsLimitPriceSheetStory />,
    ['mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('button', { name: '−2%' }).click();
            await page.getByRole('button', { name: /%$/ }).first().click();
        }
    }
);

screenshotEachMode(
    'PerpsLimitPriceSheet wrong side',
    () => <PerpsLimitPriceSheetStory limitPrice="67000" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitPriceSheet passes the stop loss',
    () => <PerpsLimitPriceSheetStory limitPrice="64000" stopLoss="64818.9" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitPriceSheet resting order passes the stop loss',
    () => <PerpsLimitPriceSheetStory limitPrice="64000" stopLoss="64818.9" resting />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitPriceSheet short',
    () => <PerpsLimitPriceSheetStory side="short" />,
    ['mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('button', { name: '+5%' }).click();
        }
    }
);

test('PerpsLimitPriceSheet fills, flips between price and percent, and applies the price', async ({
    mount,
    page
}) => {
    await mount(<PerpsLimitPriceSheetStory />);
    const dialog = page.getByRole('dialog');
    const field = dialog.getByRole('textbox', { name: NAME });
    const set = dialog.getByRole('button', { name: 'Set', exact: true });
    await expect(set).toBeDisabled();

    await dialog.getByRole('button', { name: '−1%' }).click();
    await expect(field).toHaveValue('65480.3');

    await dialog.getByRole('button', { name: '−1%' }).first().click();
    await expect(field).toHaveValue('-1');

    await field.fill('1');
    await expect(dialog.getByRole('alert')).toHaveText(
        'The Limit price must be at or below the current price.'
    );
    await expect(set).toBeDisabled();

    await dialog.getByRole('button', { name: 'MID' }).click();
    await expect(field).toHaveValue('0');
    await set.click();
    await expect(page.getByTestId('limit-price-story')).toHaveAttribute('data-applied', '66141.7');
});

test('PerpsLimitPriceSheet refuses a new order past its stop loss', async ({ mount, page }) => {
    await mount(<PerpsLimitPriceSheetStory limitPrice="64000" stopLoss="64818.9" />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toHaveText(/^Below your Stop Loss \(.+\)$/);
    await expect(dialog.getByRole('button', { name: 'Set', exact: true })).toBeDisabled();
});

test('PerpsLimitPriceSheet moves a resting order past its stop loss and says it goes', async ({
    mount,
    page
}) => {
    await mount(<PerpsLimitPriceSheetStory limitPrice="64000" stopLoss="64818.9" resting />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toHaveText(/Stop Loss will be removed$/);
    await dialog.getByRole('button', { name: 'Set', exact: true }).click();
    await expect(page.getByTestId('limit-price-story')).toHaveAttribute('data-applied', '64000');
});
