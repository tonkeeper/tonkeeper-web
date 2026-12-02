/* eslint-disable import/no-extraneous-dependencies */
import { Address } from '@ton/core';
import { describe, expect, it } from 'vitest';
import { Network } from '../../entries/network';
import { isTonAddressForNetwork } from '../addressNetwork';

const raw = '0:83dfd552e63729b472fcbcc8c45ebcc6691702558b68ec7527e1ba403a0f31a8';
const address = Address.parse(raw);
const main = address.toString({ testOnly: false });
const mainNonBounceable = address.toString({ testOnly: false, bounceable: false });
const testBounceable = address.toString({ testOnly: true });
const testNonBounceable = address.toString({ testOnly: true, bounceable: false });

describe('isTonAddressForNetwork', () => {
    it('accepts mainnet forms on mainnet', () => {
        expect(isTonAddressForNetwork(main, Network.MAINNET)).toBe(true);
        expect(isTonAddressForNetwork(mainNonBounceable, Network.MAINNET)).toBe(true);
    });

    it('rejects test-only forms on mainnet', () => {
        expect(isTonAddressForNetwork(testBounceable, Network.MAINNET)).toBe(false);
        expect(isTonAddressForNetwork(testNonBounceable, Network.MAINNET)).toBe(false);
    });

    it('accepts test-only forms on testnet and rejects mainnet forms', () => {
        expect(isTonAddressForNetwork(testNonBounceable, Network.TESTNET)).toBe(true);
        expect(isTonAddressForNetwork(main, Network.TESTNET)).toBe(false);
    });

    it('accepts raw addresses on both networks', () => {
        expect(isTonAddressForNetwork(raw, Network.MAINNET)).toBe(true);
        expect(isTonAddressForNetwork(raw, Network.TESTNET)).toBe(true);
    });
});
