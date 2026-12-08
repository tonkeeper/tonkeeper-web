import { expect, screenshot, screenshotEachMode, test } from '../../../../../playwright/test';
import { PerpsRiskDisclosure } from './PerpsRiskDisclosure';

// Edge cases the screenshot suite targets:
//   - the footnote centred under the page content.
//   - the sheet: title, the disclosure text on a card, both terms links and
//     OK in the footer, as a bottom sheet on mobile and a dialog on desktop.

const WRAP = 'w-[390px] bg-backgroundPage py-4';

screenshot('PerpsRiskDisclosure footnote', () => (
    <div className={WRAP}>
        <PerpsRiskDisclosure />
    </div>
));

screenshotEachMode(
    'PerpsRiskDisclosure sheet',
    () => (
        <div className={WRAP}>
            <PerpsRiskDisclosure />
        </div>
    ),
    ['desktop', 'mobile'],
    {
        target: 'dialog',
        interact: async (component, page) => {
            await component.getByText('Risk Disclosure · Powered by Lighter').click();
            await expect(page.getByRole('dialog')).toBeVisible();
        }
    }
);

test('PerpsRiskDisclosure opens the sheet and OK closes it', async ({ mount, page }) => {
    const c = await mount(
        <div className={WRAP}>
            <PerpsRiskDisclosure />
        </div>
    );
    await c.getByText('Risk Disclosure · Powered by Lighter').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Lighter’s terms' })).toBeVisible();
    await dialog.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
});
