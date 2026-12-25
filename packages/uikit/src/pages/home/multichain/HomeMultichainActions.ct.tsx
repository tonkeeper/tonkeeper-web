import { expect, test } from '../../../../playwright/test';
import { HomeMultichainActions } from './HomeMultichainActions';

test('HomeMultichainActions shows every action by default', async ({ mount }) => {
    const c = await mount(
        <div>
            <HomeMultichainActions compact />
        </div>
    );
    for (const name of ['Send', 'Add Funds', 'Swap', 'Stake']) {
        await expect(c.getByRole('button', { name })).toBeVisible();
    }
});

test('HomeMultichainActions follows the config flags', async ({ mount }) => {
    const c = await mount(
        <div>
            <HomeMultichainActions compact />
        </div>,
        {
            hooksConfig: {
                flags: { disable_swap: true, disable_staking: true, disable_exchange_methods: true }
            }
        }
    );
    await expect(c.getByRole('button', { name: 'Send' })).toBeVisible();
    await expect(c.getByRole('button', { name: 'Receive' })).toBeVisible();
    for (const name of ['Add Funds', 'Swap', 'Stake']) {
        await expect(c.getByRole('button', { name })).toHaveCount(0);
    }
});
