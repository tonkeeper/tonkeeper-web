/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { PerpsApi } from '../perpsApi';
import { PerpsActivationDelegate } from '../perpsAccountActivation';

vi.mock('../../../chains/chainkitLoader', () => ({
    chainkit: () => ({
        PerpsAccountState: { Companion: { create: (...args: unknown[]) => args } }
    }),
    loadChainkit: async () => ({})
}));

const delegateFor = (
    account: { accountIndex?: number; l1Address?: string },
    stored: number | undefined
) =>
    new PerpsActivationDelegate(
        { account: { getAccount: async () => account } } as unknown as PerpsApi,
        3,
        'aa',
        '0xAbC',
        stored,
        async () => undefined
    );

describe('perps activation owner check', () => {
    it('records the account number once the owner matches', async () => {
        const delegate = delegateFor({ accountIndex: 111, l1Address: '0xabc' }, undefined);
        await delegate.accountState();
        expect(delegate.ownedAccountIndex).toBe(111);
    });

    it('refuses an account bound to another address', async () => {
        const delegate = delegateFor({ accountIndex: 111, l1Address: '0xdef' }, undefined);
        await expect(delegate.accountState()).rejects.toMatchObject({ kind: 'protocolFailure' });
    });

    it('refuses an account number that differs from the saved one', async () => {
        const delegate = delegateFor({ accountIndex: 999, l1Address: '0xabc' }, 111);
        await expect(delegate.accountState()).rejects.toMatchObject({ kind: 'protocolFailure' });
        expect(delegate.ownedAccountIndex).toBeUndefined();
    });
});
