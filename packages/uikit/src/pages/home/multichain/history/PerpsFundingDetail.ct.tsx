import { expect, screenshot, test } from '../../../../../playwright/test';
import {
    perpsDeposit,
    perpsWithdrawal,
    perpsWithdrawalFailed,
    perpsWithdrawalPending,
    perpsWithdrawalRefunded
} from './perpsHistoryDetailFixture';
import { PerpsFundingDetail } from './PerpsFundingDetail';

const FRAME = 'w-[390px] bg-backgroundPage py-6';

screenshot('PerpsFundingDetail deposit', () => (
    <div className={FRAME}>
        <PerpsFundingDetail activity={perpsDeposit} kind="deposit" walletName="Main" />
    </div>
));

screenshot('PerpsFundingDetail withdrawal with payout', () => (
    <div className={FRAME}>
        <PerpsFundingDetail activity={perpsWithdrawal} kind="withdrawal" walletName="Main" />
    </div>
));

screenshot('PerpsFundingDetail withdrawal pending', () => (
    <div className={FRAME}>
        <PerpsFundingDetail activity={perpsWithdrawalPending} kind="withdrawal" walletName="Main" />
    </div>
));

screenshot('PerpsFundingDetail withdrawal refunded', () => (
    <div className={FRAME}>
        <PerpsFundingDetail
            activity={perpsWithdrawalRefunded}
            kind="withdrawal"
            walletName="A very long wallet name that does not fit"
        />
    </div>
));

test('a withdrawal shows the balance debit and the payout as a second line', async ({ mount }) => {
    const c = await mount(
        <PerpsFundingDetail activity={perpsWithdrawal} kind="withdrawal" walletName="Main" />
    );
    await expect(c).toContainText('− 4 USDC');
    await expect(c).toContainText('+ 0.0061 BNB');
    await expect(c).toContainText('Withdrawn on');
    await expect(c).toContainText('Withdrawn from');
    await expect(c).toContainText('Perps balance');
    await expect(c).toContainText('Lighter');
    await expect(c).toContainText('Network fee');
    await expect(c).toContainText('Transaction hash');
    await expect(c).not.toContainText('Status');
});

test('a deposit leads with the wallet token it came from', async ({ mount }) => {
    const c = await mount(
        <PerpsFundingDetail activity={perpsDeposit} kind="deposit" walletName="Main" />
    );
    await expect(c).toContainText('− 100 USDT');
    await expect(c).toContainText('+ 99.8 USDC');
    await expect(c).toContainText('Deposited on');
    await expect(c).toContainText('Deposited to');
});

test('a pending withdrawal shows Pending and no outcome date', async ({ mount }) => {
    const c = await mount(
        <PerpsFundingDetail activity={perpsWithdrawalPending} kind="withdrawal" walletName="Main" />
    );
    await expect(c).toContainText('Pending');
    await expect(c).toContainText('Withdrawal ·');
    await expect(c).not.toContainText('Withdrawn on');
});

test('a failed withdrawal names the outcome in the status row', async ({ mount }) => {
    const refunded = await mount(
        <PerpsFundingDetail
            activity={perpsWithdrawalRefunded}
            kind="withdrawal"
            walletName="Main"
        />
    );
    await expect(refunded).toContainText('Status');
    await expect(refunded).toContainText('Refunded');
    await refunded.unmount();

    const failed = await mount(
        <PerpsFundingDetail activity={perpsWithdrawalFailed} kind="withdrawal" walletName="Main" />
    );
    await expect(failed).toContainText('Failed');
});
