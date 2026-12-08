import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsWithdrawAmountStory } from './PerpsWithdrawAmountStory';

// Edge cases the screenshot suite targets:
//   - empty: `$0`, Review off.
//   - an amount typed: what it is in the payout asset, Review on.
//   - under the minimum, and over the balance: the message in place of `Available`.
//   - an asset without a price: no line under the amount.
//   - a 30-digit amount stays inside the card.

const NAME = 'Withdraw Perps balance';
const options = { target: 'dialog' } as const;

screenshotEachMode(
    'PerpsWithdrawAmount empty',
    () => <PerpsWithdrawAmountStory />,
    ['desktop', 'mobile'],
    options
);

screenshotEachMode(
    'PerpsWithdrawAmount filled',
    () => <PerpsWithdrawAmountStory initialAmount="712" />,
    ['desktop', 'mobile'],
    options
);

screenshotEachMode(
    'PerpsWithdrawAmount below minimum',
    () => <PerpsWithdrawAmountStory initialAmount="0.5" />,
    ['mobile'],
    options
);

screenshotEachMode(
    'PerpsWithdrawAmount over the balance',
    () => <PerpsWithdrawAmountStory initialAmount="800" />,
    ['mobile'],
    options
);

screenshotEachMode(
    'PerpsWithdrawAmount asset without a price',
    () => <PerpsWithdrawAmountStory initialAmount="712" withoutPrice />,
    ['mobile'],
    options
);

screenshotEachMode(
    'PerpsWithdrawAmount long amount',
    () => (
        <PerpsWithdrawAmountStory
            available="999999999999999999999999999999"
            initialAmount="183025352535253525353253525353.53"
        />
    ),
    ['mobile'],
    options
);

test('PerpsWithdrawAmount bounds the amount and reviews it', async ({ mount, page }) => {
    await mount(<PerpsWithdrawAmountStory />);
    const dialog = page.getByRole('dialog');
    const field = dialog.getByRole('textbox', { name: NAME });
    const review = dialog.getByRole('button', { name: 'Review' });
    const story = page.getByTestId('withdraw-story');
    await expect(review).toBeDisabled();

    await field.fill('0.5');
    await expect(dialog.getByText('Minimum withdrawal is 1 USDC')).toBeVisible();
    await expect(review).toBeDisabled();

    await field.fill('800');
    await expect(review).toBeDisabled();

    await dialog.getByRole('button', { name: 'MAX' }).click();
    await expect(field).toHaveValue('712.56');
    await review.click();
    await expect(story).toHaveAttribute('data-result', 'review:712.56');
});
