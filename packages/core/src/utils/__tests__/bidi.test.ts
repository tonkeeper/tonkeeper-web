/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { stripBidiControls } from '../bidi';

const c = (...codes: number[]) => String.fromCodePoint(...codes);

describe('stripBidiControls', () => {
    it('removes the withdrawal example controls', () => {
        expect(
            stripBidiControls(`Authorize withdrawal amount: ${c(0x202e)}100${c(0x202c)} TON`)
        ).toBe('Authorize withdrawal amount: 100 TON');
    });

    it('removes both ends of each range', () => {
        expect(stripBidiControls(`a${c(0x202a)}b${c(0x202e)}c${c(0x2066)}d${c(0x2069)}e`)).toBe(
            'abcde'
        );
    });

    it('keeps characters just outside the ranges', () => {
        const text = `a${c(0x2029)}b${c(0x202f)}c${c(0x2065)}d${c(0x206a)}e`;
        expect(stripBidiControls(text)).toBe(text);
    });

    it('keeps RTL letters', () => {
        const text = `${c(0x5e9, 0x5dc, 0x5d5, 0x5dd)} ${c(0x645, 0x631, 0x62d, 0x628, 0x627)}`;
        expect(stripBidiControls(text)).toBe(text);
    });

    it('returns an empty string for controls only', () => {
        expect(stripBidiControls(c(0x202a, 0x202e, 0x2066, 0x2069))).toBe('');
    });
});
