/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { toAnalyticsAssetChain } from '../asset-chain';

describe('toAnalyticsAssetChain', () => {
    it('reports every multichain network under its own code', () => {
        const chains = [
            'ton',
            'eth',
            'base',
            'arb',
            'bsc',
            'polygon',
            'sol',
            'avax',
            'robinhood',
            'tron',
            'btc'
        ];
        for (const chain of chains) {
            expect(toAnalyticsAssetChain(chain)).toBe(chain);
        }
    });

    it('reports an unknown or missing chain as multichain', () => {
        expect(toAnalyticsAssetChain('newchain')).toBe('multichain');
        expect(toAnalyticsAssetChain(undefined)).toBe('multichain');
    });
});
