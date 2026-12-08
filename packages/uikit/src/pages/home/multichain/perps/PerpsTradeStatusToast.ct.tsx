import { screenshot } from '../../../../../playwright/test';
import { PerpsTradeStatusToastView } from './PerpsTradeStatusToast';

// Edge cases the screenshot suite targets:
//   - an order on its way: the loader and the long text with margin and leverage.
//   - a fill: the green check.
//   - a failure: the text alone.

// The toast is fixed to the window; a transform makes this frame its window.
const WRAP = 'relative h-[96px] w-[390px] bg-backgroundPage [transform:translateZ(0)]';

screenshot('PerpsTradeStatusToast opening', () => (
    <div className={WRAP}>
        <PerpsTradeStatusToastView
            status={{ operationId: 'a', text: 'Opening BTC long: $2.93 · 5x', phase: 'pending' }}
        />
    </div>
));

screenshot('PerpsTradeStatusToast opened', () => (
    <div className={WRAP}>
        <PerpsTradeStatusToastView
            status={{ operationId: 'a', text: 'Opened BTC long: $2.93 · 5x', phase: 'done' }}
        />
    </div>
));

screenshot('PerpsTradeStatusToast failed', () => (
    <div className={WRAP}>
        <PerpsTradeStatusToastView
            status={{ operationId: 'a', text: 'Couldn’t open position', phase: 'failed' }}
        />
    </div>
));
