import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';

import { expect, test } from '../../../../../playwright/test';
import { SwapInProgressPillView } from './SwapInProgressPill';

const TON = {
    assetId: 'ton/mainnet/coin',
    name: 'Toncoin',
    symbol: 'TON',
    decimals: 9,
    image: '',
    verification: 'whitelist' as const
};
const USDT_TRON = {
    assetId: 'tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    name: 'Tether USD',
    symbol: 'USDT',
    decimals: 6,
    image: '',
    verification: 'whitelist' as const
};

const swap = (status: MultichainActivity['status']): MultichainActivity => ({
    activityType: 'swap',
    status,
    blockTimeMs: Date.parse('2024-09-04T17:32:00Z'),
    fromChain: 'ton',
    toChain: 'tron',
    direction: 'self',
    txIds: ['ton:0xa'],
    outToken: TON,
    outAmount: '1000000000',
    inToken: USDT_TRON,
    inAmount: '3000000'
});

const PILL = 'Swap in progress';

test('SwapInProgressPill shows while the latest swap is pending', async ({ mount, page }) => {
    await mount(<SwapInProgressPillView activity={swap('pending')} />);

    await expect(page.getByRole('button', { name: PILL })).toBeVisible();
});

test('SwapInProgressPill hides when the latest swap is done', async ({ mount, page }) => {
    await mount(<SwapInProgressPillView activity={swap('confirmed')} />);

    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);
});

test('SwapInProgressPill hides when the latest swap failed', async ({ mount, page }) => {
    await mount(<SwapInProgressPillView activity={swap('failed')} />);

    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);
});

test('SwapInProgressPill renders nothing without swaps', async ({ mount, page }) => {
    await mount(<SwapInProgressPillView activity={undefined} />);

    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);
});

test('SwapInProgressPill opens the swap details on tap', async ({ mount, page }) => {
    await mount(<SwapInProgressPillView activity={swap('pending')} />);

    await page.getByRole('button', { name: PILL }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
});

test('SwapInProgressPill reports a swap that settles, then leaves', async ({ mount, page }) => {
    const component = await mount(<SwapInProgressPillView activity={swap('pending')} />);
    await expect(page.getByRole('button', { name: PILL })).toBeVisible();

    await component.update(<SwapInProgressPillView activity={swap('confirmed')} />);

    await expect(page.getByRole('button', { name: 'Swapped' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Swapped' })).toHaveCount(0, { timeout: 5000 });
});

test('SwapInProgressPill reports a swap that fails', async ({ mount, page }) => {
    const component = await mount(<SwapInProgressPillView activity={swap('pending')} />);

    await component.update(<SwapInProgressPillView activity={swap('failed')} />);

    await expect(page.getByRole('button', { name: 'Swap failed' })).toBeVisible();
});

test('SwapInProgressPill closes in flight and stays closed after a remount', async ({
    mount,
    page
}) => {
    const component = await mount(<SwapInProgressPillView activity={swap('pending')} />);

    await page.getByRole('button', { name: 'Close' }).click();

    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await component.unmount();
    await mount(<SwapInProgressPillView activity={swap('pending')} />);
    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);
});

test('SwapInProgressPill closed in flight still reports the result', async ({ mount, page }) => {
    const component = await mount(<SwapInProgressPillView activity={swap('pending')} />);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('button', { name: PILL })).toHaveCount(0);

    await component.update(<SwapInProgressPillView activity={swap('confirmed')} />);

    await expect(page.getByRole('button', { name: 'Swapped' })).toBeVisible();
});

test('SwapInProgressPill keeps a long token name inside the screen', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const long = {
        ...TON,
        assetId: 'ton/mainnet/jetton/long',
        symbol: 'SUPERLONGTOKENNAME'.repeat(3)
    };
    await mount(<SwapInProgressPillView activity={{ ...swap('pending'), outToken: long }} />);

    const status = await page.getByRole('button', { name: PILL }).boundingBox();
    const close = await page.getByRole('button', { name: 'Close' }).boundingBox();
    expect(status!.x).toBeGreaterThanOrEqual(0);
    expect(close!.x + close!.width).toBeLessThanOrEqual(320);
});
