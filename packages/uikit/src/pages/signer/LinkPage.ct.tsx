import { expect, test } from '../../../playwright/test';
import { SignerLinkConfirmation } from './LinkPage';

const ADDRESS = 'UQCwgQlaxgG1Ahu0F5OnjVN9XeXuOT8uHMk5ZVrkQY6y4yFj';

test('SignerLinkConfirmation shows name, address and the watch-only note', async ({ mount }) => {
    const c = await mount(
        <SignerLinkConfirmation
            name="MySigner"
            address={ADDRESS}
            alreadyAdded={false}
            isLoading={false}
            onConfirm={() => {}}
            onCancel={() => {}}
        />
    );
    await expect(c.getByTestId('signer-link-name')).toHaveText('MySigner');
    await expect(c.getByTestId('signer-link-address')).toHaveText(ADDRESS);
    await expect(c.getByText(/watch-only/)).toBeVisible();
});

test('SignerLinkConfirmation calls onConfirm only on tap and onCancel on cancel', async ({
    mount
}) => {
    let confirmed = 0;
    let cancelled = 0;
    const c = await mount(
        <SignerLinkConfirmation
            name="MySigner"
            address={ADDRESS}
            alreadyAdded={false}
            isLoading={false}
            onConfirm={() => confirmed++}
            onCancel={() => cancelled++}
        />
    );
    expect(confirmed).toBe(0);
    await c.getByTestId('signer-link-confirm').click();
    expect(confirmed).toBe(1);
    await c.getByTestId('signer-link-cancel').click();
    expect(cancelled).toBe(1);
});

test('SignerLinkConfirmation hides confirm for an account that already exists', async ({
    mount
}) => {
    const c = await mount(
        <SignerLinkConfirmation
            name="MySigner"
            address={ADDRESS}
            alreadyAdded
            isLoading={false}
            onConfirm={() => {}}
            onCancel={() => {}}
        />
    );
    await expect(c.getByTestId('signer-link-confirm')).toHaveCount(0);
});
