/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { FetchError, ResponseError } from '../../tonApiV2';
import { TimeoutError } from '../../utils/common';
import { isTonApiUnavailable } from '../network';

const answered = (status: number) => new ResponseError(new Response('{}', { status }));

describe('isTonApiUnavailable', () => {
    it('is true when tonapi gave no verdict', () => {
        expect(isTonApiUnavailable(new FetchError(new TimeoutError()))).toBe(true);
        expect(isTonApiUnavailable(answered(429))).toBe(true);
        expect(isTonApiUnavailable(answered(502))).toBe(true);
    });

    it('is false when tonapi rejected the request', () => {
        expect(isTonApiUnavailable(answered(400))).toBe(false);
        expect(isTonApiUnavailable(answered(404))).toBe(false);
        expect(isTonApiUnavailable(new Error('parse'))).toBe(false);
    });
});
