/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { parsePerpsFundingAssetId, PERPS_USDT_TON_ASSET_ID } from '../perpsFundingAssetId';

describe('parsePerpsFundingAssetId networks', () => {
    it('reads the coins of the chains a deposit can be signed on', () => {
        for (const network of ['eth', 'base', 'bsc', 'arb', 'polygon', 'avax', 'tron', 'btc']) {
            expect(parsePerpsFundingAssetId(`${network}/mainnet/coin`)?.network).toBe(network);
        }
    });

    it('refuses Solana, whose payloads are not readable here', () => {
        expect(parsePerpsFundingAssetId('sol/mainnet/coin')).toBeUndefined();
    });
});

describe('parsePerpsFundingAssetId on TON', () => {
    it('reads the coin and USD₮', () => {
        expect(parsePerpsFundingAssetId('ton/mainnet/coin')).toEqual({
            raw: 'ton/mainnet/coin',
            network: 'ton'
        });
        expect(parsePerpsFundingAssetId(PERPS_USDT_TON_ASSET_ID)).toEqual({
            raw: PERPS_USDT_TON_ASSET_ID,
            network: 'ton',
            tokenAddress: '0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe'
        });
    });

    it('refuses any other jetton', () => {
        expect(parsePerpsFundingAssetId(`ton/mainnet/jetton/0:${'ab'.repeat(32)}`)).toBeUndefined();
    });
});
