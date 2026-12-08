import type { Page } from 'playwright-core';

import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PerpsOpenFormStory } from './PerpsOpenFormStory';

// Edge cases the screenshot suite targets:
//   - empty: `$0`, `Size: $0`, Review off.
//   - a margin typed: the size at the leverage, Auto Close set.
//   - the size shown in the base asset after the toggle.
//   - more than the free funds: `Insufficient funds · Deposit`, Review off.
//   - under the market minimum: `Minimum margin $N`, Review off.
//   - a 30-digit margin stays inside the hero card.
//   - short, and no price yet: the size cannot flip to the base asset.
//   - a limit order: its own price in the title, which opens the limit price sheet.

const NAME = 'Long BTC';

const fill = (value: string) => async (_component: unknown, page: Page) => {
    await page.getByRole('textbox', { name: NAME }).fill(value);
};

screenshotEachMode('PerpsOpenForm empty', () => <PerpsOpenFormStory />, ['desktop', 'mobile'], {
    target: 'dialog'
});

screenshotEachMode(
    'PerpsOpenForm filled',
    () => <PerpsOpenFormStory autoClose="TP 68.1K / SL 64.7K" />,
    ['desktop', 'mobile'],
    { target: 'dialog', interact: fill('20') }
);

screenshotEachMode('PerpsOpenForm size in base', () => <PerpsOpenFormStory />, ['mobile'], {
    target: 'dialog',
    interact: async (component, page) => {
        await fill('20')(component, page);
        await page.getByRole('button', { name: /Size:/ }).click();
    }
});

screenshotEachMode('PerpsOpenForm insufficient', () => <PerpsOpenFormStory />, ['mobile'], {
    target: 'dialog',
    interact: fill('800')
});

screenshotEachMode(
    'PerpsOpenForm below minimum',
    () => <PerpsOpenFormStory minimumMargin="5" />,
    ['mobile'],
    { target: 'dialog', interact: fill('2') }
);

screenshotEachMode(
    'PerpsOpenForm long amount',
    () => <PerpsOpenFormStory available="999999999999999999999999999999" />,
    ['mobile'],
    { target: 'dialog', interact: fill('898989898989898989898989898989') }
);

screenshotEachMode(
    'PerpsOpenForm short without price',
    () => <PerpsOpenFormStory side="short" withoutPrice />,
    ['mobile'],
    {
        target: 'dialog',
        interact: async (_component, page) => {
            await page.getByRole('textbox', { name: 'Short BTC' }).fill('20');
        }
    }
);

const result = (page: Page) => page.getByTestId('perps-open-story');

test('PerpsOpenForm reviews the typed margin and MAX fills the free funds', async ({
    mount,
    page
}) => {
    await mount(<PerpsOpenFormStory />);
    const dialog = page.getByRole('dialog');
    const review = dialog.getByRole('button', { name: 'Review' });
    await expect(review).toBeDisabled();

    await dialog.getByRole('textbox', { name: NAME }).fill('20');
    await expect(dialog.getByText(/Size: \$\s?540/)).toBeVisible();
    await review.click();
    await expect(result(page)).toHaveAttribute('data-result', 'review:20');

    await dialog.getByRole('button', { name: 'MAX' }).click();
    await expect(dialog.getByRole('textbox', { name: NAME })).toHaveValue('712.56');
});

test('PerpsOpenForm rows and links report what was pressed', async ({ mount, page }) => {
    await mount(<PerpsOpenFormStory />);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Leverage/ }).click();
    await expect(result(page)).toHaveAttribute('data-result', 'leverage');
    await dialog.getByRole('button', { name: /Auto Close/ }).click();
    await expect(result(page)).toHaveAttribute('data-result', 'auto-close');
    await dialog.getByRole('button', { name: 'Market' }).click();
    await expect(result(page)).toHaveAttribute('data-result', 'order-type');
    await dialog.getByRole('button', { name: 'Deposit' }).click();
    await expect(result(page)).toHaveAttribute('data-result', 'deposit');
});

test('PerpsOpenForm refuses a margin over the free funds', async ({ mount, page }) => {
    await mount(<PerpsOpenFormStory />);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: NAME }).fill('800');
    await expect(dialog.getByText('Insufficient funds')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Review' })).toBeDisabled();
});

screenshotEachMode(
    'PerpsOpenForm limit order',
    () => <PerpsOpenFormStory limitPrice="65993" />,
    ['mobile'],
    { target: 'dialog', interact: fill('20') }
);

test('PerpsOpenForm with a limit order opens its price and its type from the title', async ({
    mount,
    page
}) => {
    await mount(<PerpsOpenFormStory limitPrice="65993" />);
    const dialog = page.getByRole('dialog');
    const story = page.getByTestId('perps-open-story');

    await dialog.getByRole('button', { name: /^Price/ }).click();
    await expect(story).toHaveAttribute('data-result', 'limit-price');
    await dialog.getByRole('button', { name: 'Limit' }).click();
    await expect(story).toHaveAttribute('data-result', 'order-type');
});
