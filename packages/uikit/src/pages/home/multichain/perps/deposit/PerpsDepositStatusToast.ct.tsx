import { expect, screenshot, test } from '../../../../../../playwright/test';
import { PerpsDepositStatusToastView } from './PerpsDepositStatusToast';

// Edge cases the screenshot suite targets:
//   - a deposit on its way: the loader and `Adding funds`.
//   - a credit: the green check and `Funds deposited`.
//   - a failure and a refund: the text alone.

// The toast is fixed to the window; a transform makes this frame its window.
const WRAP = 'relative h-[96px] w-[390px] bg-backgroundPage [transform:translateZ(0)]';

screenshot('PerpsDepositStatusToast adding', () => (
    <div className={WRAP}>
        <PerpsDepositStatusToastView status="adding" />
    </div>
));

screenshot('PerpsDepositStatusToast deposited', () => (
    <div className={WRAP}>
        <PerpsDepositStatusToastView status="deposited" />
    </div>
));

screenshot('PerpsDepositStatusToast failed', () => (
    <div className={WRAP}>
        <PerpsDepositStatusToastView status="failed" />
    </div>
));

screenshot('PerpsDepositStatusToast refunded', () => (
    <div className={WRAP}>
        <PerpsDepositStatusToastView status="refunded" />
    </div>
));

test('PerpsDepositStatusToast names a credit', async ({ mount, page }) => {
    await mount(
        <div className={WRAP}>
            <PerpsDepositStatusToastView status="deposited" />
        </div>
    );
    await expect(page.getByRole('status')).toHaveText('Funds deposited');
});
