/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { ChainId } from '../../chains/types';
import type { AccountMultichain } from '../../entries/account';
import { Network } from '../../entries/network';
import { rampWalletAddress } from '../rampWalletAddress';

const TON_RAW = '0:1111111111111111111111111111111111111111111111111111111111111111';
const TON_FRIENDLY = 'UQAREREREREREREREREREREREREREREREREREREREREREbvW';
const TON_FRIENDLY_TESTNET = '0QAREREREREREREREREREREREREREREREREREREREREREQBc';

const ADDRESSES: Partial<Record<ChainId, string>> = {
    ton: TON_RAW,
    tron: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    evm: '0xdAC17F958D2ee523a2206206994597C13D831ec7'
};

const account = {
    getWalletByChain: (chain: ChainId) =>
        ADDRESSES[chain] ? { rawAddress: ADDRESSES[chain] } : undefined
} as Pick<AccountMultichain, 'getWalletByChain'>;

describe('rampWalletAddress', () => {
    it.each([
        'ton/mainnet/coin',
        'ton/mainnet/jetton/0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe'
    ])('returns the user-friendly TON address for %s', assetId => {
        expect(rampWalletAddress(account, assetId)).toBe(TON_FRIENDLY);
    });

    it('marks the TON address as testnet on testnet', () => {
        expect(rampWalletAddress(account, 'ton/mainnet/coin', Network.TESTNET)).toBe(
            TON_FRIENDLY_TESTNET
        );
    });

    it.each([
        ['tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', ADDRESSES.tron],
        ['eth/mainnet/coin', ADDRESSES.evm],
        ['bsc/mainnet/coin', ADDRESSES.evm]
    ])('returns the address of %s as stored', (assetId, address) => {
        expect(rampWalletAddress(account, assetId)).toBe(address);
    });

    it('returns undefined for a chain the account has no wallet on', () => {
        expect(rampWalletAddress(account, 'btc/mainnet/coin')).toBeUndefined();
    });

    it('returns undefined for an unknown network', () => {
        expect(rampWalletAddress(account, 'unknown/mainnet/coin')).toBeUndefined();
    });
});
