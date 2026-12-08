import type { Page } from 'playwright-core';

import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsDepositAmountStory } from './PerpsDepositAmountStory';

// Edge cases the screenshot suite targets:
//   - empty: no quote area, a secondary `Enter amount` button.
//   - an amount with a quote: the two-row card and the note under it.
//   - the quote loading and the quote missing, each as one line.
//   - an amount under the minimum replaces the balance line in red.
//   - a 40-digit amount stays inside the hero card.
//   - the asset sheet over the amount screen, the chosen asset checked.

const fill = (value: string) => async (_component: unknown, page: Page) => {
    await page.getByRole('textbox', { name: 'Deposit to Perps' }).fill(value);
};

screenshotEachMode(
    'PerpsDepositAmount empty',
    () => <PerpsDepositAmountStory />,
    ['desktop', 'mobile'],
    { target: 'dialog' }
);

screenshotEachMode(
    'PerpsDepositAmount with quote',
    () => <PerpsDepositAmountStory />,
    ['desktop', 'mobile'],
    { target: 'dialog', interact: fill('350') }
);

screenshotEachMode(
    'PerpsDepositAmount fetching quote',
    () => <PerpsDepositAmountStory quote="loading" />,
    ['mobile'],
    { target: 'dialog', interact: fill('350') }
);

screenshotEachMode(
    'PerpsDepositAmount no quote',
    () => <PerpsDepositAmountStory quote="unavailable" />,
    ['mobile'],
    { target: 'dialog', interact: fill('350') }
);

screenshotEachMode(
    'PerpsDepositAmount below minimum',
    () => <PerpsDepositAmountStory minimum="5" />,
    ['mobile'],
    { target: 'dialog', interact: fill('1') }
);

screenshotEachMode(
    'PerpsDepositAmount long amount',
    () => <PerpsDepositAmountStory quote="ready-no-fees" />,
    ['mobile'],
    { target: 'dialog', interact: fill('8989898989898989898989898989898989898989') }
);

screenshotEachMode(
    'PerpsDepositAmount choose asset',
    () => <PerpsDepositAmountStory choosing />,
    ['desktop', 'mobile'],
    { target: 'page' }
);

test('Review is off until an amount has a quote, and passes the amount', async ({
    mount,
    page
}) => {
    await mount(<PerpsDepositAmountStory />);
    await expect(page.getByRole('button', { name: 'Enter amount' })).toBeDisabled();
    await page.getByRole('textbox', { name: 'Deposit to Perps' }).fill('350');
    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page.getByTestId('perps-deposit-story')).toHaveAttribute(
        'data-result',
        '350:false'
    );
});

test('MAX fills the balance and the fiat pill flips the entry', async ({ mount, page }) => {
    await mount(<PerpsDepositAmountStory />);
    const input = page.getByRole('textbox', { name: 'Deposit to Perps' });
    await page.getByRole('button', { name: 'MAX' }).click();
    await expect(input).toHaveValue('2345');
    await page.getByRole('button', { name: /\$/ }).first().click();
    await expect(input).toHaveValue('4774.18');
});

test('No quote disables the button under its own label', async ({ mount, page }) => {
    await mount(<PerpsDepositAmountStory quote="unavailable" />);
    await page.getByRole('textbox', { name: 'Deposit to Perps' }).fill('350');
    await expect(page.getByRole('button', { name: 'No quote' })).toBeDisabled();
});

test('choosing another asset starts from an empty amount', async ({ mount, page }) => {
    await mount(<PerpsDepositAmountStory />);
    const input = page.getByRole('textbox', { name: 'Deposit to Perps' });
    await input.fill('350');
    await page.getByRole('button', { name: /GRAM/ }).click();
    await page.getByRole('button', { name: /USD₮/ }).click();
    await expect(page.getByRole('textbox', { name: 'Deposit to Perps' })).toHaveValue('');
    await expect(page.getByText(/Available: 3.906 USD₮/)).toBeVisible();
});
