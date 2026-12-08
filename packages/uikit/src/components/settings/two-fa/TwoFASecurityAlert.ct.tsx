import { expect, test } from '../../../../playwright/test';
import { TwoFASecurityAlert } from './TwoFASecurityAlert';

test('unavailable state has no action button', async ({ mount }) => {
    const component = await mount(<TwoFASecurityAlert state="unavailable" />);
    await expect(component).toHaveAttribute('data-testid', 'two-fa-security-unavailable');
    await expect(component).toBeVisible();
    await expect(component.getByRole('button')).toHaveCount(0);
});

test('compromised and blocked states have no action button', async ({ mount }) => {
    for (const state of ['foreign_compromised', 'orphan_blocked'] as const) {
        const component = await mount(<TwoFASecurityAlert state={state} />);
        await expect(component.getByRole('button')).toHaveCount(0);
        await component.unmount();
    }
});

test('removable states offer one action button', async ({ mount }) => {
    for (const state of ['foreign_removable', 'orphan_removable'] as const) {
        const component = await mount(<TwoFASecurityAlert state={state} />);
        await expect(component.getByRole('button')).toHaveCount(1);
        await component.unmount();
    }
});
