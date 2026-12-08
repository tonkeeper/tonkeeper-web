import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsDepositConfirmStory } from './PerpsDepositConfirmStory';

// Edge cases the screenshot suite targets:
//   - the full table: wallet, amount with fiat, credit, minimum, fees in
//     dollars and the arrival time.
//   - the quote still loading: the values wait and Confirm is off.
//   - the network fee in its own coin with the dollars under it.
//   - no fee price and no arrival time: the Fees row closes the table.
//   - a first deposit: the activation note under the arrival time.
//   - a refusal under the table, Confirm off.
//   - long values wrap inside the rows.
//   - the settled row in place of the button.
//   - the Fees hint open, on two lines.

screenshotEachMode(
    'PerpsDepositConfirm ready',
    () => <PerpsDepositConfirmStory />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm loading',
    () => <PerpsDepositConfirmStory variant="loading" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm fee in coin',
    () => <PerpsDepositConfirmStory variant="fee-in-coin" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm fee unknown',
    () => <PerpsDepositConfirmStory variant="fee-unknown" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm first deposit',
    () => <PerpsDepositConfirmStory variant="first-deposit" />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm error',
    () => <PerpsDepositConfirmStory variant="error" />,
    ['mobile'],
    {
        target: 'dialog',
        // The sheet scrolls to the error; without motion it lands before the shot.
        setupPage: page => page.emulateMedia({ reducedMotion: 'reduce' })
    }
);

screenshotEachMode(
    'PerpsDepositConfirm long values',
    () => <PerpsDepositConfirmStory variant="long" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm done',
    () => <PerpsDepositConfirmStory status="done" />,
    ['mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositConfirm fees hint',
    () => <PerpsDepositConfirmStory />,
    ['mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('button', { name: 'Fees' }).click();
            await expect(page.getByRole('tooltip')).toBeVisible();
        }
    }
);

test('PerpsDepositConfirm names the asset and the arrival time', async ({ mount, page }) => {
    await mount(<PerpsDepositConfirmStory />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Deposit GRAM')).toBeVisible();
    await expect(dialog.getByText('Up to 2 min')).toBeVisible();
});

test('PerpsDepositConfirm keeps Confirm off until an unknown fee is accepted', async ({
    mount,
    page
}) => {
    await mount(<PerpsDepositConfirmStory variant="fee-unknown-approval" />);
    const dialog = page.getByRole('dialog');
    const confirm = dialog.getByRole('button', { name: 'Confirm' });
    await expect(
        dialog.getByText('The network fee is unknown until the approval is sent.')
    ).toBeVisible();
    await expect(confirm).toBeDisabled();
    await dialog.getByText('I accept the unknown network fee').click();
    await expect(confirm).toBeEnabled();
});
