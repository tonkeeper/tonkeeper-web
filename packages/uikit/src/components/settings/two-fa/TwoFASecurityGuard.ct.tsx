import { expect, test } from '../../../../playwright/test';
import { TwoFASecurityGuardModal } from './TwoFASecurityGuard';

test('a blocking state cannot be closed and offers a wallet switch and support', async ({
    mount,
    page
}) => {
    let closed = 0;
    let switched = 0;
    let support = 0;
    await mount(
        <TwoFASecurityGuardModal
            state="foreign_removable"
            isOpen
            onRemove={() => {}}
            onSwitchWallet={() => switched++}
            onContactSupport={() => support++}
            onLater={() => closed++}
        />
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Remove plugin' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Switch wallet' }).click();
    expect(switched).toBe(1);

    await dialog.getByRole('button', { name: 'Contact support' }).click();
    expect(support).toBe(1);
    expect(closed).toBe(0);
});

test('the stale-entry state can be put off', async ({ mount, page }) => {
    let closed = 0;
    await mount(
        <TwoFASecurityGuardModal
            state="orphan_removable"
            isOpen
            onRemove={() => {}}
            onSwitchWallet={() => {}}
            onContactSupport={() => {}}
            onLater={() => closed++}
        />
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Switch wallet' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Contact support' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Later' }).click();
    expect(closed).toBe(1);
});
