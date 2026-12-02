/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it } from 'vitest';
import { isRequestHandled, markRequestHandled, resetHandledRequests } from '../handledRequests';

const sessionA = { clientSessionId: 'session-a' };
const sessionB = { clientSessionId: 'session-b' };

describe('handledRequests', () => {
    beforeEach(() => resetHandledRequests());

    it('reports only marked ids as handled', () => {
        markRequestHandled(sessionA, 'a');
        markRequestHandled(sessionA, 7);

        expect(isRequestHandled(sessionA, 'a')).toBe(true);
        expect(isRequestHandled(sessionA, 7)).toBe(true);
        expect(isRequestHandled(sessionA, 'b')).toBe(false);
    });

    it('keeps the same id from different sessions apart', () => {
        markRequestHandled(sessionA, '3');

        expect(isRequestHandled(sessionA, '3')).toBe(true);
        expect(isRequestHandled(sessionB, '3')).toBe(false);
    });

    it('drops the oldest id once the limit is exceeded', () => {
        for (let i = 0; i < 501; i++) {
            markRequestHandled(sessionA, i);
        }

        expect(isRequestHandled(sessionA, 0)).toBe(false);
        expect(isRequestHandled(sessionA, 1)).toBe(true);
        expect(isRequestHandled(sessionA, 500)).toBe(true);
    });
});
