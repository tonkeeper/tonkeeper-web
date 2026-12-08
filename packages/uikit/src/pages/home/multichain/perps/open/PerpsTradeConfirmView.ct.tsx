import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsTradeConfirmStory } from './PerpsTradeConfirmStory';

// Edge cases the screenshot suite targets:
//   - ready: every row, Auto Close with its chevron.
//   - loading: the priced rows wait, Confirm off.
//   - no Auto Close: the row is left out and the fee row closes the card.
//   - the venue gives no liquidation price: `Unavailable`.
//   - short: the title.
//   - an error under the card, Confirm off.
//   - 30-digit values and a long market name wrap inside the card.
//   - sending and done in the footer.

screenshotEachMode(
    'PerpsTradeConfirm ready',
    () => <PerpsTradeConfirmStory />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm loading',
    () => <PerpsTradeConfirmStory variant="loading" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm without auto close',
    () => <PerpsTradeConfirmStory variant="without-auto-close" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm no liquidation',
    () => <PerpsTradeConfirmStory variant="no-liquidation" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm short',
    () => <PerpsTradeConfirmStory variant="short" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm error',
    () => <PerpsTradeConfirmStory variant="error" />,
    ['desktop', 'mobile'],
    {
        target: 'dialog',
        // The sheet scrolls to the error; without motion it lands before the shot.
        setupPage: page => page.emulateMedia({ reducedMotion: 'reduce' })
    }
);

screenshotEachMode(
    'PerpsTradeConfirm long values',
    () => <PerpsTradeConfirmStory variant="long" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm sending',
    () => <PerpsTradeConfirmStory status="sending" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsTradeConfirm done',
    () => <PerpsTradeConfirmStory status="done" />,
    ['mobile'],
    { target: 'dialog' }
);

test('PerpsTradeConfirm opens Auto Close from its row and confirms', async ({ mount, page }) => {
    await mount(<PerpsTradeConfirmStory />);
    const dialog = page.getByRole('dialog');
    const story = page.getByTestId('perps-confirm-story');

    await expect(dialog.getByText('Open Long BTC')).toBeVisible();
    await dialog.getByRole('button', { name: /Auto Close/ }).click();
    await expect(story).toHaveAttribute('data-result', 'auto-close');
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(story).toHaveAttribute('data-result', 'confirm');
});

test('PerpsTradeConfirm keeps Confirm off while the order is priced', async ({ mount, page }) => {
    await mount(<PerpsTradeConfirmStory variant="loading" />);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Confirm' })).toBeDisabled();
});
