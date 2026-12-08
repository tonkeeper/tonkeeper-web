import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';

import { expect, screenshot, test } from '../../../../../playwright/test';
import { MultichainHistoryRow } from './MultichainHistoryRow';

const LIGHTER_USDC = {
    assetId: 'lighter/mainnet/3',
    name: 'USDC',
    symbol: 'USDC',
    decimals: 6,
    image: '',
    verification: 'trusted' as const
};
const ARB_USDC = {
    assetId: 'arb/mainnet/erc20/0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    name: 'USDC',
    symbol: 'USDC',
    decimals: 6,
    image: '',
    verification: 'trusted' as const
};

const AT = Date.parse('2024-09-04T17:32:00Z');

const position = (
    activityType: MultichainActivity['activityType'],
    perps: Record<string, unknown>,
    legs: Partial<MultichainActivity> = {}
): MultichainActivity => ({
    activityType,
    status: 'confirmed',
    blockTimeMs: AT,
    fromChain: 'lighter',
    toChain: 'lighter',
    direction: 'self',
    txIds: [],
    meta: { perps: { symbol: 'BTC', side: 'long', ...perps } },
    ...legs
});

const opened = position('perps.position_opened', { margin_usd: '25.5', leverage: '10' });
const increasedShort = position('perps.position_increased', {
    side: 'short',
    margin_usd: '10'
});
const closedProfit = position(
    'perps.position_closed',
    { reason: 'manual', result_pct: '12.4' },
    { inToken: LIGHTER_USDC, inAmount: '3160000' }
);
const reducedLoss = position(
    'perps.position_reduced',
    { side: 'short', reason: 'manual' },
    { outToken: LIGHTER_USDC, outAmount: '1250000' }
);
const takeProfit = position(
    'perps.position_closed',
    { reason: 'take_profit' },
    { inToken: LIGHTER_USDC, inAmount: '8000000' }
);
const stopLoss = position(
    'perps.position_closed',
    { reason: 'stop_loss' },
    { outToken: LIGHTER_USDC, outAmount: '4000000' }
);
const liquidated = position(
    'perps.position_closed',
    { reason: 'liquidation' },
    { outToken: LIGHTER_USDC, outAmount: '25500000' }
);

const deposit: MultichainActivity = {
    activityType: 'perps.balance_deposit',
    status: 'confirmed',
    blockTimeMs: AT,
    fromChain: 'arb',
    toChain: 'lighter',
    direction: 'out',
    txIds: ['arb:0x1'],
    inToken: LIGHTER_USDC,
    inAmount: '50000000',
    outToken: ARB_USDC,
    outAmount: '50000000',
    meta: { perps: { account_index: 0 } }
};
const pendingDeposit: MultichainActivity = { ...deposit, status: 'pending' };

const withdrawal: MultichainActivity = {
    activityType: 'perps.balance_withdrawal',
    status: 'confirmed',
    blockTimeMs: AT,
    fromChain: 'lighter',
    toChain: 'arb',
    direction: 'out',
    txIds: ['arb:0x3'],
    outToken: LIGHTER_USDC,
    outAmount: '2340000',
    inToken: ARB_USDC,
    inAmount: '2316259',
    feeToken: LIGHTER_USDC,
    feeAmount: '23741',
    meta: { perps: { account_index: 0 } }
};
const failedWithdrawal: MultichainActivity = { ...withdrawal, status: 'failed' };

const CARD = 'w-[360px] overflow-hidden rounded-medium bg-backgroundPage';

const ROWS: [string, MultichainActivity][] = [
    ['opened', opened],
    ['increased short', increasedShort],
    ['closed with profit', closedProfit],
    ['reduced with loss', reducedLoss],
    ['take profit', takeProfit],
    ['stop loss', stopLoss],
    ['liquidated', liquidated],
    ['deposit', deposit],
    ['pending deposit', pendingDeposit],
    ['withdrawal', withdrawal],
    ['failed withdrawal', failedWithdrawal]
];

ROWS.forEach(([name, activity]) =>
    screenshot(`PerpsHistoryRow ${name}`, () => (
        <div className={CARD}>
            <MultichainHistoryRow activity={activity} />
        </div>
    ))
);

test('an open names the side and shows the margin unsigned', async ({ mount }) => {
    const c = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={opened} />
        </div>
    );
    await expect(c).toContainText('Long opened');
    await expect(c).toContainText('BTC Perps');
    await expect(c).toContainText(/\$\s25\.50/);
    await expect(c).not.toContainText('+');
});

test('a profit reads positive and a loss negative', async ({ mount }) => {
    const profit = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={closedProfit} />
        </div>
    );
    await expect(profit).toContainText('Long closed');
    await expect(profit).toContainText(/\+\s\$\s3\.16/);
    await profit.unmount();

    const loss = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={reducedLoss} />
        </div>
    );
    await expect(loss).toContainText('Short reduced');
    await expect(loss).toContainText(/−\s\$\s1\.25/);
});

test('a trigger close is titled by its reason', async ({ mount }) => {
    const c = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={takeProfit} />
            <MultichainHistoryRow activity={stopLoss} />
            <MultichainHistoryRow activity={liquidated} />
        </div>
    );
    await expect(c).toContainText('TP executed');
    await expect(c).toContainText('SL executed');
    await expect(c).toContainText('Long Liquidated');
});

test('a withdrawal shows the debit as sent, without the fee added', async ({ mount }) => {
    const c = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={withdrawal} />
        </div>
    );
    await expect(c).toContainText('Withdrawal');
    await expect(c).toContainText('Perps balance');
    await expect(c).toContainText(/−\s\$\s2\.34/);
});

test('a pending deposit shows the Pending status', async ({ mount }) => {
    const c = await mount(
        <div className={CARD}>
            <MultichainHistoryRow activity={pendingDeposit} />
        </div>
    );
    await expect(c).toContainText('Deposit');
    await expect(c).toContainText('Pending');
    await expect(c).toContainText(/\+\s\$\s50/);
});
