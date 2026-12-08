/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { PerpsAccountState } from '../perpsAccount';
import { perpsTradingSession } from '../perpsAccountSession';

vi.mock('../../../chains/chainkitLoader', () => ({
    chainkit: () => ({
        Perpetual: { Companion: { lighterChainId: 1, lighterApiKeyIndex: 3 } }
    })
}));
vi.mock('../perpsTradingKey', () => ({
    loadPerpetual: async () => ({
        lighter: { signingKey: () => ({ publicKeyHex: 'aa' }) }
    })
}));
vi.mock('../trading/perpsPlannerSdk', () => ({ perpsValue: (value: unknown) => value }));

const active = (accountIndex: number): PerpsAccountState => ({
    kind: 'active',
    accountIndex,
    hasL2Key: true,
    hasRoToken: true,
    l1Address: '0xabc'
});

describe('perpsTradingSession', () => {
    it('starts no session while no account number is saved', async () => {
        expect(await perpsTradingSession(active(111), 'key', undefined)).toBeUndefined();
    });

    it('starts no session when the backend names another account than the saved one', async () => {
        expect(await perpsTradingSession(active(999), 'key', 111)).toBeUndefined();
    });

    it('starts the session with the saved account number', async () => {
        expect(await perpsTradingSession(active(111), 'key', 111)).toEqual({
            accountIndex: 111n,
            apiKeyIndex: 3
        });
    });

    it('starts no session without a trading key', async () => {
        expect(await perpsTradingSession(active(111), undefined, 111)).toBeUndefined();
    });
});
