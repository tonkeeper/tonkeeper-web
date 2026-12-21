import { expect, test } from '../../../../../playwright/test';
import { SwapAlert } from './SwapAlert';

test('SwapAlert shows its message and routes both actions', async ({ mount }) => {
    const clicked: string[] = [];
    const component = await mount(
        <SwapAlert
            icon={<span />}
            title="Price changed"
            body="You will now receive about 12 TON."
            primaryLabel="Swap Anyway"
            secondaryLabel="Back to Swap"
            onPrimary={() => clicked.push('primary')}
            onSecondary={() => clicked.push('secondary')}
        />
    );

    await expect(component).toContainText('Price changed');
    await expect(component).toContainText('You will now receive about 12 TON.');
    await component.getByRole('button', { name: 'Swap Anyway' }).click();
    await component.getByRole('button', { name: 'Back to Swap' }).click();
    expect(clicked).toEqual(['primary', 'secondary']);
});

test('SwapAlert blocks the primary action while it is disabled', async ({ mount }) => {
    const component = await mount(
        <SwapAlert
            icon={<span />}
            title="Price changed"
            body="Body"
            primaryLabel="Swap Anyway"
            secondaryLabel="Back to Swap"
            primaryDisabled
            onPrimary={() => {}}
            onSecondary={() => {}}
        />
    );

    await expect(component.getByRole('button', { name: 'Swap Anyway' })).toBeDisabled();
});
