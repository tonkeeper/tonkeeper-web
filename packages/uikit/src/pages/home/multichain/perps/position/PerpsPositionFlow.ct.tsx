import type { Page } from 'playwright-core';

import { PERPS_ACCOUNTS } from '../../../../../../playwright/perpsFixtures';
import { mockPerpsAccount } from '../../../../../../playwright/perpsMocks';
import { expect, screenshotEachMode, test } from '../../../../../../playwright/test';
import { PERPS_FLOW_POSITION } from './perpsPositionFixture';
import { PerpsPositionFlowHarness } from './PerpsPositionFlowHarness';

// Edge cases the screenshot suite targets:
//   - Cash Out: the close confirmation, fee and receive still being priced.
//   - Cash Out of a short at a loss: the title, a red P&L and the fee, priced.
//   - Edit: the sheet with Add and Reduce.
//   - Add: the form with the size it makes of the position, then its confirmation.
//   - Reduce: the form bounded by the position's worth, then its confirmation priced.
//   - Adjust Margin: its sheet, the amount form with the balance and the new liquidation, and the priced
//     confirmation of a reduce.

const hooksConfig = { deviceSession: true };
const setupPage = (page: Page) => mockPerpsAccount(page, 'pending');
const options = { target: 'dialog', setupPage, hooksConfig } as const;

const pick =
    (row: string, amount?: string, review = false) =>
    async (_c: unknown, page: Page) => {
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: row }).click();
        if (amount === undefined) return;
        await page.getByRole('dialog').getByRole('textbox').fill(amount);
        if (review) await page.getByRole('dialog').getByRole('button', { name: 'Review' }).click();
    };

screenshotEachMode(
    'PerpsPositionFlow cash out',
    () => <PerpsPositionFlowHarness action="cashOut" />,
    ['desktop', 'mobile'],
    options
);

screenshotEachMode(
    'PerpsPositionFlow cash out a short at a loss',
    () => (
        <PerpsPositionFlowHarness
            action="cashOut"
            priced
            position={{
                ...PERPS_FLOW_POSITION,
                side: 'short',
                equityUsd: 18.25,
                roiPercent: -8.75,
                unrealizedPnlUsd: -1.75
            }}
        />
    ),
    ['mobile'],
    {
        ...options,
        interact: async (_c, page) => {
            await expect(page.getByRole('dialog').getByText(/^\$\s*0(\.00)?$/)).toBeVisible();
        }
    }
);

screenshotEachMode(
    'PerpsPositionFlow edit sheet',
    () => <PerpsPositionFlowHarness action="edit" />,
    ['desktop', 'mobile'],
    options
);

screenshotEachMode(
    'PerpsPositionFlow add form',
    () => <PerpsPositionFlowHarness action="edit" />,
    ['mobile'],
    { ...options, interact: pick('Add to position', '20') }
);

screenshotEachMode(
    'PerpsPositionFlow reduce form',
    () => <PerpsPositionFlowHarness action="edit" />,
    ['mobile'],
    { ...options, interact: pick('Reduce position', '10') }
);

screenshotEachMode(
    'PerpsPositionFlow reduce confirm',
    () => <PerpsPositionFlowHarness action="edit" priced />,
    ['desktop', 'mobile'],
    // The confirmation lies over the form, so the page is the target, not the first dialog.
    { ...options, target: 'page', interact: pick('Reduce position', '10', true) }
);

screenshotEachMode(
    'PerpsPositionFlow margin sheet',
    () => <PerpsPositionFlowHarness action="margin" />,
    ['mobile'],
    options
);

screenshotEachMode(
    'PerpsPositionFlow add margin form',
    () => <PerpsPositionFlowHarness action="margin" priced />,
    ['desktop', 'mobile'],
    {
        ...options,
        setupPage: (page: Page) => mockPerpsAccount(page, PERPS_ACCOUNTS.active),
        interact: async (component, page) => {
            await pick('Add margin', '20')(component, page);
            await expect(page.getByRole('dialog').getByText(/61,580\./)).toBeVisible();
        }
    }
);

screenshotEachMode(
    'PerpsPositionFlow reduce margin confirm',
    () => <PerpsPositionFlowHarness action="margin" priced />,
    ['mobile'],
    { ...options, target: 'page', interact: pick('Reduce margin', '10', true) }
);

test('PerpsPositionFlow reduce shows the new size and cannot exceed the position', async ({
    mount,
    page
}) => {
    await setupPage(page);
    await mount(<PerpsPositionFlowHarness action="edit" />, { hooksConfig });
    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'Reduce position' }).click();
    await expect(dialog.getByText('Reduce Long BTC')).toBeVisible();

    await dialog.getByRole('textbox').fill('10');
    await expect(dialog.getByText(/540 → .*270/)).toBeVisible();

    await dialog.getByRole('textbox').fill('30');
    await expect(dialog.getByRole('button', { name: 'Review' })).toBeDisabled();

    await dialog.getByRole('textbox').fill('10');
    await dialog.getByRole('button', { name: 'Review' }).click();
    await expect(page.getByRole('dialog').getByText('You close')).toBeVisible();
});
