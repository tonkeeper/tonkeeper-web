/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { decimalAmountToAtomicUnits, parseSolanaTransferLink } from '../solanaTransferLink';

const RECIPIENT = 'HLT1cw2FTfgMJ2DNZHQpcr19n5bqrfqBGxEuFSEWgE4r';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const REFERENCE = '82ZJ7nbGpixjeDCmEhUcmwXYfvurzAgGdtSMuHnUgyny';

describe('parseSolanaTransferLink', () => {
    it('reads a native transfer with and without an amount', () => {
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=0.001`)).toEqual({
            address: RECIPIENT,
            assetId: 'sol/mainnet/coin',
            decimalAmount: '0.001'
        });
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}`)).toEqual({
            address: RECIPIENT,
            assetId: 'sol/mainnet/coin',
            decimalAmount: undefined
        });
    });

    it('pins an SPL token by its mint, keeping its casing', () => {
        expect(
            parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1.5&spl-token=${USDC_MINT}`)
        ).toEqual({
            address: RECIPIENT,
            assetId: `sol/mainnet/spl/${USDC_MINT}`,
            decimalAmount: '1.5'
        });
    });

    it('ignores display-only parameters', () => {
        expect(
            parseSolanaTransferLink(
                `solana:${RECIPIENT}?amount=1&label=Michael&message=Thanks%20for%20all%20the%20fish`
            )?.decimalAmount
        ).toBe('1');
    });

    it('accepts any scheme casing and surrounding whitespace', () => {
        expect(parseSolanaTransferLink(` SOLANA:${RECIPIENT}\n`)?.address).toBe(RECIPIENT);
    });

    it('rejects a reference, even without a value', () => {
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1&reference=${REFERENCE}`)).toBe(
            null
        );
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1&reference`)).toBe(null);
    });

    it('rejects a memo but treats an empty one as absent', () => {
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1&memo=OrderId12345`)).toBe(
            null
        );
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1&memo=`)?.address).toBe(
            RECIPIENT
        );
    });

    it('rejects transaction requests', () => {
        expect(parseSolanaTransferLink('solana:https://example.com/solana-pay')).toBe(null);
        expect(
            parseSolanaTransferLink('solana:https%3A%2F%2Fexample.com%2Fsolana-pay%3Forder%3D12345')
        ).toBe(null);
    });

    it('rejects a recipient that is not a 32-byte public key', () => {
        for (const link of [
            'solana:',
            `solana:${RECIPIENT.slice(0, 20)}?amount=1`,
            `solana:${RECIPIENT}0?amount=1`,
            'solana:TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
            'solana:0x8e23ee67d1332ad560396262c48ffbb01f93d052'
        ]) {
            expect(parseSolanaTransferLink(link)).toBe(null);
        }
    });

    it('rejects an invalid spl-token', () => {
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?spl-token=USDC`)).toBe(null);
        expect(parseSolanaTransferLink(`solana:${RECIPIENT}?spl-token=`)).toBe(null);
    });

    it('rejects a malformed amount', () => {
        for (const amount of [
            '',
            '.5',
            '-1',
            '+1',
            '1e3',
            '1,5',
            '1.2.3',
            'abc',
            '0x10',
            '1%2000'
        ]) {
            expect(parseSolanaTransferLink(`solana:${RECIPIENT}?amount=${amount}`)).toBe(null);
        }
    });

    it('takes the first occurrence of a parameter', () => {
        expect(
            parseSolanaTransferLink(`solana:${RECIPIENT}?amount=1&amount=2`)?.decimalAmount
        ).toBe('1');
    });

    it('ignores other payloads', () => {
        expect(parseSolanaTransferLink(RECIPIENT)).toBe(null);
        expect(parseSolanaTransferLink('ethereum:0x8e23ee67d1332ad560396262c48ffbb01f93d052')).toBe(
            null
        );
        expect(parseSolanaTransferLink(`ton://transfer/${RECIPIENT}`)).toBe(null);
    });
});

describe('decimalAmountToAtomicUnits', () => {
    it('converts whole units with the asset decimals', () => {
        expect(decimalAmountToAtomicUnits('0.001', 9)).toBe('1000000');
        expect(decimalAmountToAtomicUnits('12', 6)).toBe('12000000');
        expect(decimalAmountToAtomicUnits('1.', 2)).toBe('100');
        expect(decimalAmountToAtomicUnits('007.5', 1)).toBe('75');
        expect(decimalAmountToAtomicUnits('1.500000000000', 6)).toBe('1500000');
    });

    it('refuses an amount finer than the decimals allow', () => {
        expect(decimalAmountToAtomicUnits('0.0000000001', 9)).toBe(null);
        expect(decimalAmountToAtomicUnits('1.0000001', 6)).toBe(null);
    });
});
