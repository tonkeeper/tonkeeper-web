import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsLimitOrderActionsStory } from './PerpsLimitOrderStory';

// Edge cases the screenshot suite targets:
//   - the order's price with Edit and Cancel order.
//   - an order under the market minimum: the notice, Edit off.

screenshotEachMode(
    'PerpsLimitOrderActionsSheet',
    () => <PerpsLimitOrderActionsStory />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsLimitOrderActionsSheet below minimum',
    () => <PerpsLimitOrderActionsStory belowMinimum />,
    ['mobile'],
    { target: 'dialog' }
);

test('PerpsLimitOrderActionsSheet edits or cancels the order', async ({ mount, page }) => {
    await mount(<PerpsLimitOrderActionsStory />);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect(page.getByTestId('limit-actions')).toHaveAttribute('data-taken', 'cancel');
    await dialog.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('limit-actions')).toHaveAttribute('data-taken', 'edit');
});

test('PerpsLimitOrderActionsSheet only cancels an order under the market minimum', async ({
    mount,
    page
}) => {
    await mount(<PerpsLimitOrderActionsStory belowMinimum />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toHaveText(
        'The remaining size is below the market minimum.'
    );
    await expect(dialog.getByRole('button', { name: 'Edit' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel order' })).toBeEnabled();
});
