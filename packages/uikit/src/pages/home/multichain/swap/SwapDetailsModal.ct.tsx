import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';

import { expect, test } from '../../../../../playwright/test';
import { SwapDetailsModal } from './SwapDetailsModal';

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

const swap = (
    status: MultichainActivity['status'],
    extra: Partial<MultichainActivity> = {}
): MultichainActivity => ({
    activityType: 'swap',
    status,
    blockTimeMs: Date.parse('2024-09-04T17:32:00Z'),
    fromChain: 'ton',
    toChain: 'tron',
    direction: 'self',
    txIds: ['ton:4d1e1608aa00000000000000000000000000000000000000000000000000beef'],
    explorerUrl: 'https://tonviewer.com/transaction/4d1e1608',
    outToken: TON,
    outAmount: '1000000000',
    inToken: USDT_TRON,
    inAmount: '3000000',
    feeToken: TON,
    feeAmount: '30000000',
    ...extra
});

test('SwapDetailsModal shows a pending swap with its receiving leg', async ({ mount, page }) => {
    await mount(<SwapDetailsModal activity={swap('pending')} isOpen onClose={() => {}} />);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Swap details');
    await expect(dialog).toContainText('You send');
    await expect(dialog).toContainText('You receive');
    await expect(dialog).toContainText('Pending');
    await expect(dialog).toContainText('Receiving');
    await expect(dialog.getByRole('button', { name: /Sent/ })).toBeVisible();
});

test('SwapDetailsModal shows a finished swap as done', async ({ mount, page }) => {
    await mount(<SwapDetailsModal activity={swap('confirmed')} isOpen onClose={() => {}} />);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Done');
    await expect(dialog).not.toContainText('Receiving');
    await expect(dialog).not.toContainText('Pending');
});

test('SwapDetailsModal shows a failed swap as failed', async ({ mount, page }) => {
    await mount(<SwapDetailsModal activity={swap('failed')} isOpen onClose={() => {}} />);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Failed');
    await expect(dialog).not.toContainText('Receiving');
});

test('SwapDetailsModal has no explorer button without an explorer page', async ({
    mount,
    page
}) => {
    await mount(
        <SwapDetailsModal
            activity={swap('confirmed', { explorerUrl: undefined })}
            isOpen
            onClose={() => {}}
        />
    );

    await expect(page.getByRole('dialog').getByRole('button', { name: /Sent/ })).toHaveCount(0);
});

test('SwapDetailsModal links the destination transaction of a settled cross-chain swap', async ({
    mount,
    page
}) => {
    await mount(
        <SwapDetailsModal
            activity={swap('confirmed', {
                explorerUrls: [
                    {
                        txId: 'ton:4d1e1608aa00000000000000000000000000000000000000000000000000beef',
                        chain: 'ton',
                        url: 'https://tonviewer.com/transaction/4d1e1608'
                    },
                    {
                        txId: 'tron:9b7c3e52aa00000000000000000000000000000000000000000000000000cafe',
                        chain: 'tron',
                        url: 'https://tronscan.org/#/transaction/9b7c3e52'
                    }
                ]
            })}
            isOpen
            onClose={() => {}}
        />
    );

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: /Sent/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Received/ })).toBeVisible();
});
