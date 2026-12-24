/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { arrayToCsvString, csvStringToArray, csvToDataUrl } from '../parserService';

const address = 'EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N';

describe('arrayToCsvString', () => {
    it.each(['=2+5', '+1', '-refund', '@x', '-5', '=', '+', '-', '@', '\t'])(
        'prefixes %j with an apostrophe',
        value => {
            expect(arrayToCsvString([[value]])).toBe(`'${value}`);
        }
    );

    it('prefixes and quotes a carriage return', () => {
        expect(arrayToCsvString([['\r']])).toBe(`"'\r"`);
    });

    it.each([
        ['=a,b', `"'=a,b"`],
        ['=a"b', `"'=a""b"`],
        ['=a\nb', `"'=a\nb"`]
    ])('adds the prefix before quoting %j', (value, expected) => {
        expect(arrayToCsvString([[value]])).toBe(expected);
    });

    it.each([
        ['a;=1+1', `a;'=1+1`],
        ['a;=1;-2', `a;'=1;'-2`],
        ['a;"=1+1;b', `"a;'""=1+1;b"`],
        ['a\n=1;b', `"a\n'=1;b"`],
        ['a\r\n=1;b', `"a\r\n'=1;b"`],
        ['\r=1', `"'\r'=1"`],
        ['＝1', `'＝1`],
        ['\t=1', `'\t'=1`],
        ['a\t=1', `a\t'=1`],
        ["'=x", `''=x`],
        [`'"=1`, `"''""=1"`]
    ])('neutralizes a formula after a separator inside %j', (value, expected) => {
        expect(arrayToCsvString([[value]])).toBe(expected);
        expect(csvStringToArray(expected)).toEqual([[value]]);
    });

    it.each([
        'a;b',
        'a; b',
        'abc',
        '0.5',
        address,
        'a=b',
        '1-2',
        'user@example.com',
        ' =1',
        "a'=b",
        ''
    ])('leaves %j unchanged', value => {
        expect(arrayToCsvString([[value, 'x']])).toBe(`${value},x`);
    });
});

describe('csvStringToArray', () => {
    it.each([
        ["'=2+5", '=2+5'],
        ["'+1", '+1'],
        ["'-refund", '-refund'],
        ["'@x", '@x'],
        ["'\t=1", '\t=1'],
        [`"'\r=1"`, '\r=1'],
        [`"'=a,b"`, '=a,b']
    ])('drops the apostrophe from %j', (cell, expected) => {
        expect(csvStringToArray(cell)).toEqual([[expected]]);
    });

    it.each(["'abc", "'", "''x", "it's"])('keeps the apostrophe in %j', value => {
        expect(csvStringToArray(value)).toEqual([[value]]);
    });
});

describe('CSV round trip', () => {
    it('returns the original rows', () => {
        const rows = [
            ['', '-refund', '', '=x'],
            ['+1', '@x', '\t=1', '\r=1'],
            ["'=x", "''=x", `'"=1`, `a;'=1`],
            ['=a,b', 'abc', '0.5', address],
            ['=', '+', '-', '@'],
            ['\t', '\r', '-0.5', '']
        ];

        expect(csvStringToArray(arrayToCsvString(rows))).toEqual(rows);
    });
});

describe('csvToDataUrl', () => {
    it('keeps the text after a # sign', () => {
        const csv = 'a,1,TON,invoice #12\nb,2,TON,50% off';
        const url = new URL(csvToDataUrl(csv));

        expect(url.hash).toBe('');
        expect(decodeURIComponent(url.pathname.split(',').slice(1).join(','))).toBe(csv);
    });
});
