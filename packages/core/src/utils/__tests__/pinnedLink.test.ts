/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { pinnedTonkeeperLink } from '../pinnedLink';

const BUILT_IN = 'https://tonkeeper.com/terms';

describe('pinnedTonkeeperLink', () => {
    it('keeps a link on tonkeeper.com', () => {
        expect(pinnedTonkeeperLink('https://tonkeeper.com/other-terms', BUILT_IN)).toBe(
            'https://tonkeeper.com/other-terms'
        );
    });

    it.each([
        'https://evil.example/terms',
        'https://tonkeeper.com.evil.example',
        'https://eviltonkeeper.com',
        'https://tonkeeper.com@evil.example',
        'https://www.tonkeeper.com/terms',
        'https://tonkeeper.com:8443/terms',
        'http://tonkeeper.com/terms',
        'javascript:alert(1)',
        'not a url',
        ''
    ])('falls back to the built-in link for %s', remote => {
        expect(pinnedTonkeeperLink(remote, BUILT_IN)).toBe(BUILT_IN);
    });

    it('falls back when the remote value is missing', () => {
        expect(pinnedTonkeeperLink(undefined, BUILT_IN)).toBe(BUILT_IN);
        expect(pinnedTonkeeperLink(null, BUILT_IN)).toBe(BUILT_IN);
    });
});
