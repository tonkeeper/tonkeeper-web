import { expect, screenshot, test } from '../../../../../playwright/test';
import { PerpsEventNoticeView } from './PerpsEventNotice';

// Edge cases the screenshot suite targets:
//   - a limit order filled and a TP executed: the green check.
//   - a liquidation: the red mark.
//   - an SL executed: the text alone.

// The toast is fixed to the window; a transform makes this frame its window.
const WRAP = 'relative h-[96px] w-[390px] bg-backgroundPage [transform:translateZ(0)]';

screenshot('PerpsEventNotice order filled', () => (
    <div className={WRAP}>
        <PerpsEventNoticeView kind="orderFilled" text="Order filled BTC long" />
    </div>
));

screenshot('PerpsEventNotice take profit', () => (
    <div className={WRAP}>
        <PerpsEventNoticeView kind="takeProfit" text="TP executed ETH short" />
    </div>
));

screenshot('PerpsEventNotice stop loss', () => (
    <div className={WRAP}>
        <PerpsEventNoticeView kind="stopLoss" text="SL executed SOL long" />
    </div>
));

screenshot('PerpsEventNotice liquidated', () => (
    <div className={WRAP}>
        <PerpsEventNoticeView kind="liquidated" text="Liquidated BTC long" />
    </div>
));

test('PerpsEventNotice names the event', async ({ mount, page }) => {
    await mount(
        <div className={WRAP}>
            <PerpsEventNoticeView kind="liquidated" text="Liquidated BTC long" />
        </div>
    );
    await expect(page.getByRole('status')).toHaveText('Liquidated BTC long');
});
