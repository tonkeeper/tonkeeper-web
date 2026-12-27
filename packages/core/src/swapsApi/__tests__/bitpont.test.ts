/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type {
    CrossSwapProviderError,
    CrossSwapProviderErrorCode,
    CrossSwapQuoteV3
} from '../../swapsApiGenerated/models';
import { bitpontReviewUrl } from '../bitpont';

const ethereumUsdc = 'eth/mainnet/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const baseUsdc = 'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const arbitrumUsdc = 'arb/mainnet/erc20/0xaf88d065e77c8cc2239327c5edb3a432268e5831';

const failure = (code: CrossSwapProviderErrorCode): CrossSwapProviderError => ({
    aggregator: 'relay',
    code,
    message: ''
});
const empty: CrossSwapQuoteV3 = {
    quoteId: 'private-id',
    routes: [],
    providerErrors: [failure('no_route')]
};

describe('bitpontReviewUrl', () => {
    it.each([
        ['base/mainnet/coin', baseUsdc, '/swap/base/eth/usdc/'],
        ['eth/mainnet/coin', ethereumUsdc, '/swap/ethereum/eth/usdc/'],
        ['arb/mainnet/coin', arbitrumUsdc, '/swap/arbitrum/eth/usdc/'],
        [ethereumUsdc, baseUsdc, '/bridge/ethereum/usdc/base/usdc/'],
        [baseUsdc, ethereumUsdc, '/bridge/base/usdc/ethereum/usdc/'],
        [arbitrumUsdc, baseUsdc, '/bridge/arbitrum/usdc/base/usdc/'],
        [baseUsdc, arbitrumUsdc, '/bridge/base/usdc/arbitrum/usdc/'],
        [ethereumUsdc, arbitrumUsdc, '/bridge/ethereum/usdc/arbitrum/usdc/'],
        [arbitrumUsdc, ethereumUsdc, '/bridge/arbitrum/usdc/ethereum/usdc/']
    ])('offers a fixed workspace from %s to %s', (source, destination, path) => {
        expect(bitpontReviewUrl(source, destination, empty)).toBe('https://www.bitpont.com' + path);
    });

    it.each([
        'asset_not_supported',
        'min_amount_not_met',
        'country_blocked',
        'wallet_screened',
        'insufficient_balance',
        'provider_unavailable',
        'provider_error'
    ] as CrossSwapProviderErrorCode[])('rejects no_route mixed with %s', code => {
        const quote = { ...empty, providerErrors: [failure('no_route'), failure(code)] };
        expect(bitpontReviewUrl(baseUsdc, ethereumUsdc, quote)).toBeUndefined();
    });

    it('requires an explicit, unambiguous no-route result', () => {
        const review = (quote?: CrossSwapQuoteV3) =>
            bitpontReviewUrl(baseUsdc, ethereumUsdc, quote);
        expect(review()).toBeUndefined();
        expect(review({ ...empty, providerErrors: [] })).toBeUndefined();
        expect(review({ ...empty, routes: [{}] } as CrossSwapQuoteV3)).toBeUndefined();
        expect(review({ ...empty, experimentalRoutes: [{}] } as CrossSwapQuoteV3)).toBeUndefined();
        expect(review({ ...empty, experimentalErrors: [{}] } as CrossSwapQuoteV3)).toBeUndefined();
    });

    it('never infers a route from a symbol, chain alone or a reversed pair', () => {
        for (const id of [
            'USDC',
            'base/mainnet/erc20/0xdead',
            'base/testnet/coin',
            'base/mainnet/coin?wallet=123'
        ]) {
            expect(bitpontReviewUrl(id, baseUsdc, empty)).toBeUndefined();
            expect(bitpontReviewUrl(baseUsdc, id, empty)).toBeUndefined();
        }
        expect(bitpontReviewUrl(baseUsdc, 'base/mainnet/coin', empty)).toBeUndefined();
        expect(bitpontReviewUrl(baseUsdc, baseUsdc, empty)).toBeUndefined();
    });
});
