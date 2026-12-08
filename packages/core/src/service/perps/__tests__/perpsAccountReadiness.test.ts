/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../../../Storage';
import type { PerpsAccountState } from '../perpsAccount';
import { settlePerpsStoredAccountIndex } from '../perpsAccountReadiness';
import {
    readPerpsStoredAccountIndex,
    savePerpsOwnerAddress,
    savePerpsStoredAccountIndex
} from '../perpsWalletData';

vi.mock('../../../chains/chainkitLoader', () => ({
    chainkit: () => ({}),
    loadChainkit: async () => ({})
}));

const active = (accountIndex: number, l1Address: string): PerpsAccountState => ({
    kind: 'active',
    accountIndex,
    hasL2Key: false,
    hasRoToken: false,
    l1Address
});

const settle = (storage: MemoryStorage, state: PerpsAccountState) =>
    settlePerpsStoredAccountIndex({ storage, walletId: 'w1', state });

describe('perps account number after the first deposit', () => {
    it('saves the number when the account owner is the recorded address', async () => {
        const storage = new MemoryStorage();
        await savePerpsOwnerAddress(storage, 'w1', '0xAbC');
        expect(await settle(storage, active(111, '0xabc'))).toBe(true);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBe(111);
    });

    it('does not save the number of an account bound to another address', async () => {
        const storage = new MemoryStorage();
        await savePerpsOwnerAddress(storage, 'w1', '0xabc');
        expect(await settle(storage, active(111, '0xdef'))).toBe(false);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBeUndefined();
    });

    it('does not save when no owner address was recorded', async () => {
        const storage = new MemoryStorage();
        expect(await settle(storage, active(111, '0xabc'))).toBe(false);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBeUndefined();
    });

    it('keeps a number that is already saved', async () => {
        const storage = new MemoryStorage();
        await savePerpsOwnerAddress(storage, 'w1', '0xabc');
        await savePerpsStoredAccountIndex(storage, 'w1', 111);
        expect(await settle(storage, active(999, '0xabc'))).toBe(false);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBe(111);
    });

    it('does nothing for an account that is not active', async () => {
        const storage = new MemoryStorage();
        await savePerpsOwnerAddress(storage, 'w1', '0xabc');
        expect(await settle(storage, { kind: 'inactive' })).toBe(false);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBeUndefined();
    });
});
