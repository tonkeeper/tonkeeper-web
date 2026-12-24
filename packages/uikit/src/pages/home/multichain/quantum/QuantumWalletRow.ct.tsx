import { QuantumWalletRow, QuantumWalletRowData } from './QuantumWalletRow';
import { expect, screenshot, test } from '../../../../../playwright/test';

const main: QuantumWalletRowData = {
    accountId: 'a-main',
    name: 'Main',
    emoji: '🐳',
    isW5: false,
    balance: '$ 17,471.74'
};

const savings: QuantumWalletRowData = {
    accountId: 'a-savings',
    name: 'Savings',
    emoji: '🐝',
    isW5: true,
    balance: '$ 137.16'
};

screenshot('Quantum wallet rows', () => (
    <div className="max-w-[420px] overflow-hidden rounded-medium bg-backgroundContent">
        <QuantumWalletRow wallet={savings} divider={false} checked onToggle={() => {}} />
        <QuantumWalletRow wallet={main} divider onToggle={() => {}} />
        <QuantumWalletRow wallet={{ ...main, accountId: 'a-ready' }} divider />
    </div>
));

test('clicking anywhere on a row toggles it once', async ({ mount }) => {
    let toggles = 0;
    const c = await mount(
        <QuantumWalletRow
            wallet={savings}
            divider={false}
            checked
            onToggle={() => (toggles += 1)}
        />
    );
    const row = c.getByRole('checkbox', { name: /Savings/ });
    await expect(row).toBeChecked();
    await row.click();
    expect(toggles).toBe(1);
});

test('a ready wallet cannot be toggled', async ({ mount }) => {
    const c = await mount(<QuantumWalletRow wallet={savings} divider={false} />);
    await expect(c.getByText('Ready')).toBeVisible();
    await expect(c.getByRole('checkbox')).toHaveCount(0);
});
