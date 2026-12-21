import { expect, screenshotEachMode, test } from '../../../playwright/test';
import { ProtectWalletModal } from './ProtectWalletModal';
import { KeychainProfileHarness, RequestPasswordButton } from './ProtectWalletModalHarness';

// Edge cases the suite targets:
//   - wallets stored and no password: the modal opens by itself and
//     cannot be dismissed;
//   - "Set password" leads to the password form, and a saved password
//     leads to the list of recovery phrases, which "Done" closes;
//   - it stays hidden with a password set, without wallets, or while the
//     app is locked;
//   - a wallet being added opens the password form directly, and closing
//     it cancels that request;
//   - a password with secrets still waiting to be sealed: the modal says
//     so, a password check that seals them closes it, one that does not
//     keeps it open with a retry; it cannot be put off before a check, and
//     "Later" appears only after a check that left some;
//   - on a tablet the same step also offers to sign out of all wallets,
//     behind a warning and the backup acknowledgement, with a way back;
//     when a biometry check can replace the password, only that is offered;
//   - a password from an earlier version that had Touch ID on can be
//     replaced after a Touch ID check, which then offers the phrases.

screenshotEachMode(
    'ProtectWalletModal',
    () => (
        <KeychainProfileHarness security={{ password: false }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    ),
    ['desktop'],
    { target: 'dialog' }
);

test('opens by itself and cannot be dismissed', async ({ mount, page }) => {
    await mount(
        <KeychainProfileHarness security={{ password: false }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Protect your wallet');
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(dialog).toContainText('Protect your wallet');
});

test('a saved password offers the recovery phrases, then closes', async ({ mount, page }) => {
    let saved: string | undefined;
    await mount(
        <KeychainProfileHarness security={{ password: false }} onPassword={p => (saved = p)}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Set password' }).click();
    await dialog.locator('#create-password').fill('123456');
    await dialog.locator('#create-password-confirm').fill('123456');
    await dialog.getByRole('button', { name: 'Continue' }).click();

    await expect.poll(() => saved).toBe('123456');
    await expect(dialog).toContainText('Save your recovery phrases');
    await expect(dialog.getByRole('button', { name: 'Show phrase' })).toHaveCount(1);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(dialog).toContainText('Save your recovery phrases');

    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toHaveCount(0);
});

test('stays hidden with a password set', async ({ mount, page }) => {
    await mount(
        <KeychainProfileHarness security={{ password: true }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('stays hidden without stored wallets', async ({ mount, page }) => {
    await mount(
        <KeychainProfileHarness security={{ password: false }} withStoredWallet={false}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('stays hidden while the app is locked', async ({ mount, page }) => {
    await mount(
        <KeychainProfileHarness security={{ password: false }}>
            <ProtectWalletModal locked />
        </KeychainProfileHarness>
    );
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a wallet being added goes straight to the password form', async ({ mount, page }) => {
    let result: string | undefined;
    await mount(
        <KeychainProfileHarness security={{ password: false }} withStoredWallet={false}>
            <RequestPasswordButton onSettled={r => (result = r)} />
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    await page.getByRole('button', { name: 'Add wallet' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Create password');
    await dialog.locator('#create-password').fill('123456');
    await dialog.locator('#create-password-confirm').fill('123456');
    await dialog.getByRole('button', { name: 'Continue' }).click();

    await expect.poll(() => result).toBe('set');
    await expect(dialog).toHaveCount(0);
});

test('closing the form cancels the wallet being added', async ({ mount, page }) => {
    let result: string | undefined;
    await mount(
        <KeychainProfileHarness security={{ password: false }} withStoredWallet={false}>
            <RequestPasswordButton onSettled={r => (result = r)} />
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    await page.getByRole('button', { name: 'Add wallet' }).click();
    await expect(page.getByRole('dialog')).toContainText('Create password');

    await page.keyboard.press('Escape');
    await expect.poll(() => result).toBe('cancelled');
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('secrets waiting to be sealed: a check that seals them closes the modal', async ({
    mount,
    page
}) => {
    let checks = 0;
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true }}
            onCheck={() => (checks += 1)}
            checkSealsAll
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('strengthening the protection of your wallets');
    expect(checks).toBe(0);

    await dialog.getByRole('button', { name: 'Enter password' }).click();
    await expect.poll(() => checks).toBe(1);
    await expect(dialog).toHaveCount(0);
});

test('secrets waiting to be sealed: a check that leaves some keeps the modal with a retry', async ({
    mount,
    page
}) => {
    let checks = 0;
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true }}
            onCheck={() => (checks += 1)}
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Enter password' }).click();
    await expect(dialog).toContainText('Some wallets could not be protected');

    await dialog.getByRole('button', { name: 'Enter password' }).click();
    await expect.poll(() => checks).toBe(2);
    await expect(dialog).toContainText('Some wallets could not be protected');
});

test('secrets waiting to be sealed: the modal cannot be put off before a check', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness security={{ password: true, encryptionPending: true }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('strengthening the protection of your wallets');
    await expect(dialog.getByRole('button', { name: 'Later' })).toHaveCount(0);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(dialog).toContainText('strengthening the protection of your wallets');
});

test('secrets waiting to be sealed: "Later" appears after a check that left some', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness security={{ password: true, encryptionPending: true }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Enter password' }).click();
    await expect(dialog).toContainText('Some wallets could not be protected');

    await dialog.getByRole('button', { name: 'Later' }).click();
    await expect(dialog).toHaveCount(0);
});

test('secrets waiting to be sealed: desktop does not offer to sign out', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness security={{ password: true, encryptionPending: true }}>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('strengthening the protection of your wallets');
    await expect(dialog.getByRole('button', { name: "I don't remember the password" })).toHaveCount(
        0
    );
});

test('secrets waiting to be sealed: a tablet can only seal or sign out of all wallets', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true }}
            targetEnv="tablet"
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Later' })).toHaveCount(0);

    await dialog.getByRole('button', { name: "I don't remember the password" }).click();
    await expect(dialog).toContainText('Sign out of all wallets?');
    await expect(dialog.getByText('Back up now')).toHaveCount(0);

    const signOut = dialog.getByRole('button', { name: 'Sign Out of all Accounts' });
    await expect(signOut).toBeDisabled();
    await dialog.getByRole('checkbox').first().click();
    await expect(signOut).toBeEnabled();

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(dialog).toContainText('Sign out of all wallets?');

    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dialog).toContainText('strengthening the protection of your wallets');
});

test('secrets waiting to be sealed: a tablet with a biometry reset does not offer to sign out', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true, passwordResetWithBiometry: true }}
            targetEnv="tablet"
            touchId
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(
        dialog.getByRole('button', { name: 'Forgot your password? Use Face ID / Touch ID' })
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: "I don't remember the password" })).toHaveCount(
        0
    );
});

test('secrets waiting to be sealed: Touch ID from an earlier version sets a new password', async ({
    mount,
    page
}) => {
    let reset: string | undefined;
    let checks = 0;
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true, passwordResetWithBiometry: true }}
            touchId
            onReset={p => (reset = p)}
            onResetCheck={() => (checks += 1)}
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Forgot your password? Use Touch ID' }).click();
    await expect.poll(() => checks).toBe(1);
    await expect(dialog).toContainText('Remember this password');
    await dialog.locator('#create-password').fill('654321');
    await dialog.locator('#create-password-confirm').fill('654321');
    await dialog.getByRole('button', { name: 'Continue' }).click();

    await expect.poll(() => reset).toBe('654321');
    await expect(dialog).toContainText('Save your recovery phrases');
});

test('secrets waiting to be sealed: a failed Touch ID check opens no password form', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness
            security={{ password: true, encryptionPending: true, passwordResetWithBiometry: true }}
            touchId
            resetCheck="fail"
        >
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Forgot your password? Use Touch ID' }).click();
    await page.waitForTimeout(300);
    await expect(dialog.locator('#create-password')).toHaveCount(0);
    await expect(dialog).toContainText('strengthening the protection of your wallets');
});

test('secrets waiting to be sealed: no Touch ID way without it in the earlier version', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness security={{ password: true, encryptionPending: true }} touchId>
            <ProtectWalletModal />
        </KeychainProfileHarness>
    );
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('strengthening the protection of your wallets');
    await expect(dialog.getByRole('button', { name: /Touch ID/ })).toHaveCount(0);
});

test('secrets waiting to be sealed: nothing is shown while the app is locked', async ({
    mount,
    page
}) => {
    await mount(
        <KeychainProfileHarness security={{ password: true, encryptionPending: true }}>
            <ProtectWalletModal locked />
        </KeychainProfileHarness>
    );
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toHaveCount(0);
});
