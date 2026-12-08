import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';

const coinIcon = (fill: string, glyph: string): string =>
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="${fill}"/><text x="22" y="30" font-family="sans-serif" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${glyph}</text></svg>`
    );

/**
 * Token art inline: an empty image sends the detail to the trading catalog,
 * a live host the tests don't block, so the shot would depend on the network.
 */
const USDC_IMAGE = coinIcon('#2775CA', '$');
const USDT_IMAGE = coinIcon('#26A17B', '₮');

const LIGHTER_USDC = {
    assetId: 'lighter/mainnet/3',
    name: 'USDC',
    symbol: 'USDC',
    decimals: 6,
    image: USDC_IMAGE,
    verification: 'trusted' as const
};
const BNB = {
    assetId: 'bsc/mainnet/coin',
    name: 'BNB',
    symbol: 'BNB',
    decimals: 18,
    image: '',
    verification: 'whitelist' as const
};
const ARB_USDT = {
    assetId: 'arb/mainnet/erc20/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
    name: 'Tether USD',
    symbol: 'USDT',
    decimals: 6,
    image: USDT_IMAGE,
    verification: 'whitelist' as const
};

/** The BTC market logo for screenshots, inline so the test needs no network. */
export const PERPS_BTC_IMAGE =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="#F7931A"/><path fill="#fff" d="M31.698 18.871c.438-2.928-1.79-4.501-4.839-5.551l.989-3.966-2.414-.602-.962 3.862c-.635-.159-1.287-.308-1.935-.456l.97-3.887-2.413-.601-.989 3.964c-.525-.119-1.041-.237-1.542-.362l.003-.012-3.329-.832-.642 2.579s1.791.41 1.753.436c.978.244 1.155.891 1.125 1.404l-1.126 4.518c.067.017.154.042.251.08-.081-.02-.166-.042-.255-.063l-1.579 6.329c-.12.297-.423.743-1.106.574.024.035-1.755-.438-1.755-.438l-1.198 2.763 3.141.783c.585.147 1.157.3 1.721.445l-.999 4.011 2.412.602.989-3.969c.659.179 1.298.344 1.924.499l-.986 3.95 2.414.602.999-4.004c4.117.779 7.212.465 8.515-3.259 1.05-2.998-.052-4.727-2.218-5.854 1.577-.364 2.765-1.402 3.082-3.545l-.001-.001Zm-5.515 7.734c-.746 2.998-5.794 1.378-7.43.971l1.325-5.314c1.637.409 6.884 1.217 6.105 4.343Zm.746-7.778c-.68 2.727-4.881 1.342-6.244 1.002l1.202-4.82c1.363.34 5.751.974 5.043 3.818h-.001Z"/></svg>'
    );

const AT = Date.parse('2026-02-04T16:00:00Z');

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
    feeToken: LIGHTER_USDC,
    feeAmount: '144000',
    meta: {
        perps: {
            symbol: 'BTC',
            asset_id: 'lighter/mainnet/1',
            side: 'long',
            leverage: '40',
            entry_price: '66541.7',
            ...perps
        }
    },
    ...legs
});

export const perpsOpened = position('perps.position_opened', { margin_usd: '20.5' });

export const perpsIncreasedShort = position('perps.position_increased', {
    side: 'short',
    margin_usd: '10',
    size: '0.00781',
    size_usd: '540'
});

export const perpsClosedProfit = position(
    'perps.position_closed',
    {
        reason: 'manual',
        close_price: '67541.7',
        size: '0.00781',
        size_usd: '540',
        result_pct: '10.01',
        funding_usd: '0.32'
    },
    { inToken: LIGHTER_USDC, inAmount: '10250000', inAmountUsd: 10.25 }
);

export const perpsLiquidatedShort = position(
    'perps.position_closed',
    {
        side: 'short',
        reason: 'liquidation',
        close_price: '68141.75',
        size: '0.00781',
        size_usd: '540',
        result_pct: '-100',
        funding_usd: '-0.18'
    },
    { outToken: LIGHTER_USDC, outAmount: '5160000', outAmountUsd: 5.16 }
);

export const perpsStopLossReduced = position(
    'perps.position_reduced',
    {
        reason: 'stop_loss',
        close_price: '65900',
        size: '0.0039',
        size_usd: '270',
        result_pct: '-1.01',
        funding_usd: '-0.05'
    },
    { outToken: LIGHTER_USDC, outAmount: '1250000', outAmountUsd: 1.25 }
);

/** No side, leverage or prices: an event the backend knows little about. */
export const perpsBareClose = position(
    'perps.position_closed',
    { side: undefined, leverage: undefined, entry_price: undefined, reason: 'manual' },
    { feeToken: undefined, feeAmount: undefined }
);

export const perpsDeposit: MultichainActivity = {
    activityType: 'perps.balance_deposit',
    status: 'confirmed',
    blockTimeMs: AT,
    fromChain: 'arb',
    toChain: 'lighter',
    direction: 'out',
    txIds: ['arb:0x32e5243c9d1f7a2b4c6e8f0a1b3d5e7f9a0b2c4d6e8f0a1b3d5e7f9acd891258'],
    explorerUrl: 'https://arbitrum.blockscout.com/tx/0x32e5243c',
    protocol: 'lighter',
    inToken: LIGHTER_USDC,
    inAmount: '99800000',
    inAmountUsd: 99.8,
    outToken: ARB_USDT,
    outAmount: '100000000',
    outAmountUsd: 100,
    meta: { perps: { account_index: 0 } }
};

export const perpsWithdrawal: MultichainActivity = {
    activityType: 'perps.balance_withdrawal',
    status: 'confirmed',
    blockTimeMs: AT,
    fromChain: 'lighter',
    toChain: 'bsc',
    direction: 'out',
    txIds: ['bsc:0x9b7c3e52aa11bb22cc33dd44ee55ff6677889900aabbccddeeff00112234e1a0'],
    explorerUrl: 'https://bscscan.com/tx/0x9b7c3e52',
    protocol: 'lighter',
    outToken: LIGHTER_USDC,
    outAmount: '4000000',
    outAmountUsd: 4,
    inToken: BNB,
    inAmount: '6100000000000000',
    inAmountUsd: 3.97,
    feeToken: LIGHTER_USDC,
    feeAmount: '30000',
    feeAmountUsd: 0.03,
    meta: { perps: { account_index: 0 } }
};

export const perpsWithdrawalPending: MultichainActivity = {
    ...perpsWithdrawal,
    status: 'pending',
    inToken: undefined,
    inAmount: undefined,
    inAmountUsd: undefined
};

export const perpsWithdrawalRefunded: MultichainActivity = {
    ...perpsWithdrawal,
    status: 'failed',
    inToken: undefined,
    inAmount: undefined,
    inAmountUsd: undefined,
    meta: { perps: { account_index: 0, outcome: 'refunded', failure_code: 'not_sent' } }
};

export const perpsWithdrawalFailed: MultichainActivity = {
    ...perpsWithdrawalRefunded,
    meta: { perps: { account_index: 0, outcome: 'expired', failure_code: 'other' } }
};
