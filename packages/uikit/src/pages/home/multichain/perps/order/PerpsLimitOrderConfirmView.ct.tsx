import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsLimitOrderConfirmStory } from './PerpsLimitOrderStory';

// Edge cases the screenshot suite targets:
//   - cancel: the order's price, size, leverage, TP and SL.
//   - cancel of a short without auto close.
//   - modify: old → new price, the size signed and the stop loss it removes.
//   - modify while the change is read: the new price and size wait, Confirm off.
//   - an error under the card.

screenshotEachMode(
    'PerpsLimitOrderConfirm cancel',
    () => <PerpsLimitOrderConfirmStory />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitOrderConfirm cancel short',
    () => <PerpsLimitOrderConfirmStory variant="cancel-short" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitOrderConfirm modify',
    () => <PerpsLimitOrderConfirmStory variant="modify" />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitOrderConfirm modify loading',
    () => <PerpsLimitOrderConfirmStory variant="modify-loading" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitOrderConfirm error',
    () => <PerpsLimitOrderConfirmStory variant="error" />,
    ['mobile'],
    {
        target: 'dialog',
        // The sheet scrolls to the error; without motion it lands before the shot.
        setupPage: page => page.emulateMedia({ reducedMotion: 'reduce' })
    }
);

test('PerpsLimitOrderConfirm names the order and confirms the cancel', async ({ mount, page }) => {
    await mount(<PerpsLimitOrderConfirmStory />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Cancel Long BTC order')).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByTestId('limit-confirm')).toHaveAttribute('data-confirmed', 'yes');
});

test('PerpsLimitOrderConfirm shows the new price and the leg it removes', async ({
    mount,
    page
}) => {
    await mount(<PerpsLimitOrderConfirmStory variant="modify" />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Edit Long BTC order')).toBeVisible();
    await expect(dialog.getByText(/60,800\.00/)).toBeVisible();
    await expect(dialog.getByText('Stop Loss will be removed')).toBeVisible();
    await expect(dialog.getByText('Take Profit will be removed')).toHaveCount(0);
});

test('PerpsLimitOrderConfirm waits for the planned change', async ({ mount, page }) => {
    await mount(<PerpsLimitOrderConfirmStory variant="modify-loading" />);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Confirm' })).toBeDisabled();
});
