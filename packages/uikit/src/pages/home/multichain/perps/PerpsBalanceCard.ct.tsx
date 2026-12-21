import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsBalanceCard } from './PerpsBalanceCard';
import { PerpsFundingStrip } from './PerpsFundingStrip';

// Edge cases the screenshot suite targets:
//   - resolving (no state yet) masks the amount and the button slot.
//   - unbound and inactive read $0 with a Deposit button; active shows the
//     free funds with the withdraw / deposit pair.
//   - a balance of millions shortens instead of pushing the buttons out.
//   - a funding strip sits under the balance, inside the card.

const WRAP = 'w-[390px] bg-backgroundPage p-4';

screenshot('PerpsBalanceCard resolving', () => (
    <div className={WRAP}>
        <PerpsBalanceCard state={undefined} />
    </div>
));

screenshot('PerpsBalanceCard inactive', () => (
    <div className={WRAP}>
        <PerpsBalanceCard state={{ kind: 'inactive' }} />
    </div>
));

screenshot('PerpsBalanceCard active', () => (
    <div className={WRAP}>
        <PerpsBalanceCard
            state={{
                kind: 'active',
                accountIndex: 281,
                availableBalance: '1250.75',
                hasL2Key: true,
                hasRoToken: true,
                l1Address: '0x52908400098527886e0f7030069857d2e4169ee7'
            }}
        />
    </div>
));

screenshot('PerpsBalanceCard active large balance', () => (
    <div className={WRAP}>
        <PerpsBalanceCard
            state={{
                kind: 'active',
                accountIndex: 281,
                availableBalance: '12345678.987',
                hasL2Key: true,
                hasRoToken: true,
                l1Address: '0x52908400098527886e0f7030069857d2e4169ee7'
            }}
        />
    </div>
));

screenshot('PerpsBalanceCard pending withdrawal', () => (
    <div className={WRAP}>
        <PerpsBalanceCard
            state={{
                kind: 'active',
                accountIndex: 281,
                availableBalance: '0',
                hasL2Key: true,
                hasRoToken: true,
                l1Address: '0x52908400098527886e0f7030069857d2e4169ee7'
            }}
        >
            <PerpsFundingStrip
                title="Withdrawing $712"
                duration="≈ 2 min"
                onClick={() => undefined}
            />
        </PerpsBalanceCard>
    </div>
));

test('PerpsBalanceCard unbound offers only Deposit, at $0', async ({ mount }) => {
    let deposits = 0;
    const c = await mount(
        <div className={WRAP}>
            <PerpsBalanceCard state={{ kind: 'unbound' }} onDeposit={() => deposits++} />
        </div>
    );
    await expect(c.getByText(/^\$\s?0$/)).toBeVisible();
    await expect(c.getByRole('button', { name: 'Withdraw' })).toHaveCount(0);
    await c.getByRole('button', { name: 'Deposit' }).click();
    expect(deposits).toBe(1);
});

test('PerpsBalanceCard active wires withdraw and deposit', async ({ mount }) => {
    const calls: string[] = [];
    const c = await mount(
        <div className={WRAP}>
            <PerpsBalanceCard
                state={{
                    kind: 'active',
                    accountIndex: 281,
                    availableBalance: '1250.75',
                    hasL2Key: true,
                    hasRoToken: true,
                    l1Address: '0x52908400098527886e0f7030069857d2e4169ee7'
                }}
                onDeposit={() => calls.push('deposit')}
                onWithdraw={() => calls.push('withdraw')}
            />
        </div>
    );
    await expect(c.getByText(/1,250\.75/)).toBeVisible();
    await c.getByRole('button', { name: 'Withdraw' }).click();
    await c.getByRole('button', { name: 'Deposit' }).click();
    expect(calls).toEqual(['withdraw', 'deposit']);
});
