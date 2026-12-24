/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it } from 'vitest';
import { setAppVersionHeaders } from '../../../utils/appVersion';
import { withPerpsQuoteClientParams } from '../perpsQuoteClientParams';

const BASE = 'https://x.test/tk-perps/public-api/v1';

describe('withPerpsQuoteClientParams', () => {
    beforeEach(() => setAppVersionHeaders({ version: '926.12.1' }));

    it.each([
        ['926.12.1', '926.12.1'],
        ['26.12.3-rc.2', '26.12.3']
    ])('names build %s in a deposit quote as %s', (version, build) => {
        setAppVersionHeaders({ version });
        expect(withPerpsQuoteClientParams(`${BASE}/funding/quote`)).toBe(
            `${BASE}/funding/quote?platform=web&build=${build}`
        );
    });

    it.each(['/funding/withdraw/quote', '/account', '/funding/deposit'])(
        'leaves %s as it is',
        path => {
            expect(withPerpsQuoteClientParams(`${BASE}${path}`)).toBe(`${BASE}${path}`);
        }
    );
});
