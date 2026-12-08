import { expect, screenshot, test } from '../../../../../../playwright/test';
import { PerpsPendingWithdrawRow } from './PerpsPendingWithdrawRow';

// Edge cases the screenshot suite targets:
//   - a withdrawal on its way: the tray icon with the loader badge, the
//     recipient and `Pending…` under the amount.
//   - a large amount keeps the recipient truncated, not pushed out.

const WRAP = 'w-[390px] bg-backgroundPage p-4';

screenshot('PerpsPendingWithdrawRow', () => (
    <div className={WRAP}>
        <PerpsPendingWithdrawRow amount="$712" recipient="UQA9…EsjJ" />
    </div>
));

screenshot('PerpsPendingWithdrawRow large amount', () => (
    <div className={WRAP}>
        <PerpsPendingWithdrawRow amount="$12,345,678.98" recipient="0x5290…9ee7" />
    </div>
));

test('PerpsPendingWithdrawRow names the withdrawal and opens on click', async ({ mount }) => {
    let opened = 0;
    const c = await mount(
        <div className={WRAP}>
            <PerpsPendingWithdrawRow amount="$712" recipient="UQA9…EsjJ" onClick={() => opened++} />
        </div>
    );
    await expect(c.getByText('Withdraw', { exact: true })).toBeVisible();
    await expect(c.getByText('Pending…')).toBeVisible();
    await expect(c.getByText('UQA9…EsjJ')).toBeVisible();
    await c.getByRole('button').click();
    expect(opened).toBe(1);
});
