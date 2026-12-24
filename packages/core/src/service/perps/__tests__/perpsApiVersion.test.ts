/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { PERPS_API_VERSION, withPerpsApiVersion } from '../perpsApiVersion';

describe('withPerpsApiVersion', () => {
    it('sends X-Api-Version 1.0.1 and keeps the other headers', async () => {
        const inner = vi.fn(async () => new Response('{}'));
        await withPerpsApiVersion(inner as unknown as typeof fetch)('https://x.test/a', {
            headers: { 'X-Wallet-ID': 'w' }
        });
        const init = (inner.mock.calls[0] as unknown[])[1] as RequestInit;
        const headers = new Headers(init.headers);
        expect(PERPS_API_VERSION).toBe('1.0.1');
        expect(headers.get('X-Api-Version')).toBe('1.0.1');
        expect(headers.get('X-Wallet-ID')).toBe('w');
    });
});
