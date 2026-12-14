/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import {
    SIGNER_NAME_MAX_LENGTH,
    normalizeSignerName,
    normalizeSignerPublicKey
} from '../walletService';

const KEY = 'ab'.repeat(32);

describe('normalizeSignerPublicKey', () => {
    it('accepts 64 hex characters and lowercases them', () => {
        expect(normalizeSignerPublicKey(KEY)).toBe(KEY);
        expect(normalizeSignerPublicKey(KEY.toUpperCase())).toBe(KEY);
    });

    it('rejects a missing, short, long or non-hex key', () => {
        expect(() => normalizeSignerPublicKey(null)).toThrow();
        expect(() => normalizeSignerPublicKey('abcd')).toThrow();
        expect(() => normalizeSignerPublicKey(KEY + 'ab')).toThrow();
        expect(() => normalizeSignerPublicKey('zz' + KEY.slice(2))).toThrow();
        expect(() => normalizeSignerPublicKey('0x' + KEY.slice(2))).toThrow();
    });
});

describe('normalizeSignerName', () => {
    it('returns null for a missing or blank name', () => {
        expect(normalizeSignerName(null)).toBeNull();
        expect(normalizeSignerName('   ')).toBeNull();
    });

    it('trims the name', () => {
        expect(normalizeSignerName('  Test ')).toBe('Test');
    });

    it('limits the name length', () => {
        expect(normalizeSignerName('x'.repeat(500))).toHaveLength(SIGNER_NAME_MAX_LENGTH);
    });
});
