/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import {
    canonicalAssetId,
    crossSwapAssetOf,
    isEvmSwapNetwork,
    isSameAssetId,
    swapAssetWalletId,
    swapWalletAddress
} from '../multichainSwapService';

describe('bnb / bsc network aliasing', () => {
    it('reads a legacy bnb asset id as the bsc one', () => {
        expect(
            swapAssetWalletId('bnb/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955')
        ).toBe('bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955');
        expect(swapAssetWalletId('eth/mainnet/coin')).toBe('eth/mainnet/coin');
    });

    it('treats bnb as an EVM network alongside the chain-kit codes', () => {
        expect(isEvmSwapNetwork('bnb')).toBe(true);
        expect(isEvmSwapNetwork('bsc')).toBe(true);
        expect(isEvmSwapNetwork('ton')).toBe(false);
        expect(isEvmSwapNetwork('btc')).toBe(false);
    });

    it('treats the newer EVM networks as EVM and Solana as not', () => {
        expect(isEvmSwapNetwork('polygon')).toBe(true);
        expect(isEvmSwapNetwork('avax')).toBe(true);
        expect(isEvmSwapNetwork('robinhood')).toBe(true);
        expect(isEvmSwapNetwork('sol')).toBe(false);
    });
});

describe('crossSwapAssetOf', () => {
    it('derives the chain id and family from a wallet asset row', () => {
        const asset = crossSwapAssetOf({
            assetId: 'sol/mainnet/spl/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
            image: ''
        });
        expect(asset.chainId).toBe('sol/mainnet');
        expect(asset.chainFamily).toBe('SOLANA');
        expect(asset.image).toBeUndefined();
        expect(asset.allowedCounterparts).toBeUndefined();
    });

    it('carries the aggregators the backend lists and drops unknown ones', () => {
        const asset = crossSwapAssetOf(
            { assetId: 'ton/mainnet/coin', symbol: 'TON', name: 'Toncoin', decimals: 9 },
            ['swapsxyz', 'omniston', 'newcomer']
        );
        expect(asset.supportedAggregators).toEqual(['swapsxyz', 'omniston']);
    });

    it('reads every other network as EVM', () => {
        expect(
            crossSwapAssetOf({
                assetId: 'polygon/mainnet/coin',
                symbol: 'POL',
                name: 'Polygon',
                decimals: 18
            }).chainFamily
        ).toBe('EVM');
    });
});

describe('swapWalletAddress', () => {
    const addresses = { ton: 'UQton', evm: '0xevm', btc: 'bc1btc', tron: 'Ttron', sol: 'Sol1' };

    it('pays every EVM network to the one EVM address', () => {
        for (const network of ['eth', 'polygon', 'avax', 'robinhood']) {
            expect(swapWalletAddress(`${network}/mainnet`, addresses)).toBe('0xevm');
        }
    });

    it('pays Solana to the Solana wallet', () => {
        expect(swapWalletAddress('sol/mainnet', addresses)).toBe('Sol1');
    });

    it('refuses Solana for an account without a Solana wallet', () => {
        const withoutSol = { ...addresses, sol: undefined };
        expect(() => swapWalletAddress('sol/mainnet', withoutSol)).toThrow();
    });
});

describe('canonicalAssetId', () => {
    it('lowercases EVM addresses and keeps the token type as minted', () => {
        expect(
            canonicalAssetId('eth/mainnet/erc20/0xdAC17F958D2ee523a2206206994597C13D831ec7')
        ).toBe('eth/mainnet/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7');
        expect(
            canonicalAssetId('bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955')
        ).toBe('bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955');
    });

    it('spells TON jettons with a raw address', () => {
        expect(
            canonicalAssetId('ton/mainnet/jetton/EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs')
        ).toBe(
            'ton/mainnet/jetton/0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe'
        );
    });

    it('keeps the case of Tron addresses', () => {
        expect(canonicalAssetId('tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')).toBe(
            'tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
        );
    });

    it('reads the bnb network code as bsc', () => {
        expect(canonicalAssetId('bnb/mainnet/coin')).toBe('bsc/mainnet/coin');
    });

    it('leaves coins and unparseable ids untouched', () => {
        expect(canonicalAssetId('ton/mainnet/coin')).toBe('ton/mainnet/coin');
        expect(canonicalAssetId('ton/mainnet/jetton/notanaddress')).toBe(
            'ton/mainnet/jetton/notanaddress'
        );
        expect(canonicalAssetId('ton/mainnet/stocks/0:abc')).toBe('ton/mainnet/stocks/0:abc');
    });
});

describe('isSameAssetId', () => {
    it('matches a wallet id against the lowercased Tron id the on-ramp echoes', () => {
        expect(
            isSameAssetId(
                'tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
                'tron/mainnet/trc20/tr7nhqjekqxgtci8q8zy4pl8otszgjlj6t'
            )
        ).toBe(true);
    });

    it('matches checksummed and friendly spellings of the same asset', () => {
        expect(
            isSameAssetId(
                'eth/mainnet/erc20/0xdAC17F958D2ee523a2206206994597C13D831ec7',
                'eth/mainnet/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7'
            )
        ).toBe(true);
        expect(
            isSameAssetId(
                'ton/mainnet/jetton/EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
                'ton/mainnet/jetton/0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe'
            )
        ).toBe(true);
    });

    it('matches a token type spelled `token` against the minted one', () => {
        expect(isSameAssetId('eth/mainnet/token/0xabc', 'eth/mainnet/erc20/0xABC')).toBe(true);
        expect(
            isSameAssetId(
                'sol/mainnet/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
                'sol/mainnet/spl/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
            )
        ).toBe(true);
    });

    it('compares Solana mints case-sensitively', () => {
        expect(
            canonicalAssetId('sol/mainnet/spl/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
        ).toBe('sol/mainnet/spl/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
        expect(
            isSameAssetId(
                'sol/mainnet/spl/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
                'sol/mainnet/spl/epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwytdt1v'
            )
        ).toBe(false);
    });

    it('tells different assets apart', () => {
        expect(isSameAssetId('eth/mainnet/coin', 'base/mainnet/coin')).toBe(false);
        expect(
            isSameAssetId(
                'tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
                'tron/mainnet/coin'
            )
        ).toBe(false);
    });
});
