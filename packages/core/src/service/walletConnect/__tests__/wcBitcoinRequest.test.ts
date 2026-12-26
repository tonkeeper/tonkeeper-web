import { describe, it, expect } from 'vitest';
import { bytesToHex } from '@noble/hashes/utils';

import {
    decodeBitcoinAddress,
    decodeBitcoinMessageRequest
} from '../wcBitcoinRequest';

const address = 'bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l';

describe('Bitcoin WalletConnect request validation', () => {
    it('decodes the reference P2WPKH address', () => {
        expect(bytesToHex(decodeBitcoinAddress(address))).toBe(
            '2b05d564e6a7a33c087f16e0f730d1440123799d'
        );
    });

    it('rejects an incorrect checksum', () => {
        expect(() =>
            decodeBitcoinAddress(address.slice(0, -1) + 'q')
        ).toThrow();
    });

    it('accepts the CryptoS Wallet2027 request format', () => {
        const result = decodeBitcoinMessageRequest({
            address,
            message: '48656c6c6f',
            protocol: 'bip322'
        });

        expect(result.message).toBe('Hello');
        expect(result.address).toBe(address);
    });

    it('rejects unsupported signing protocols', () => {
        expect(() => decodeBitcoinMessageRequest({
            address,
            message: '48656c6c6f',
            protocol: 'legacy'
        })).toThrow();
    });

    it('rejects malformed hex', () => {
        expect(() => decodeBitcoinMessageRequest({
            address, message: 'xyz', protocol: 'bip322'
        })).toThrow();
    });

    it('rejects invalid UTF-8', () => {
        expect(() => decodeBitcoinMessageRequest({
            address, message: 'ff', protocol: 'bip322'
        })).toThrow();
    });
});
