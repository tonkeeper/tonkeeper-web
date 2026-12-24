/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../../../Storage';
import { PerpsPendingJournal } from '../trading/perpsPendingJournal';
import {
    forgetPerpsWalletData,
    keepUnreadablePerpsJournal,
    readPerpsDepositFeeMethod,
    savePerpsDepositFeeMethod,
    readPerpsStoredAccountIndex,
    savePerpsOwnerAddress,
    savePerpsStoredAccountIndex
} from '../perpsWalletData';

describe('perps wallet data', () => {
    it('reads back the saved account number and ignores a malformed one', async () => {
        const storage = new MemoryStorage();
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBeUndefined();
        await savePerpsStoredAccountIndex(storage, 'w1', 111);
        expect(await readPerpsStoredAccountIndex(storage, 'w1')).toBe(111);
        await savePerpsStoredAccountIndex(storage, 'w2', '7' as unknown as number);
        expect(await readPerpsStoredAccountIndex(storage, 'w2')).toBeUndefined();
    });

    it('forgets journals, unreadable copies, the account number and the owner address of one wallet only', async () => {
        const storage = new MemoryStorage();
        for (const walletId of ['w1', 'w2']) {
            await savePerpsStoredAccountIndex(storage, walletId, 5);
            await savePerpsOwnerAddress(storage, walletId, '0xabc');
            await storage.set(`perps_pending_journal_${walletId}_mainnet`, '{}');
            await storage.set(`perps_funding_journal_${walletId}_mainnet`, '{}');
            await storage.set(`perps_withdraw_journal_${walletId}_mainnet`, '{}');
            await keepUnreadablePerpsJournal(
                storage,
                walletId,
                `perps_pending_journal_${walletId}_mainnet`,
                'broken'
            );
        }
        await forgetPerpsWalletData(storage, 'w1');
        expect(Object.keys(storage.storage).filter(key => key.includes('w1'))).toEqual([]);
        expect(Object.keys(storage.storage).filter(key => key.includes('w2')).length).toBe(7);
        await expect(forgetPerpsWalletData(storage, 'none')).resolves.toBeUndefined();
    });

    it('keeps the deposit fee method per wallet and forgets it with the wallet', async () => {
        const storage = new MemoryStorage();
        expect(await readPerpsDepositFeeMethod(storage, 'w1')).toBeUndefined();
        await savePerpsDepositFeeMethod(storage, 'w1', 'battery');
        await savePerpsDepositFeeMethod(storage, 'w2', 'external');
        expect(await readPerpsDepositFeeMethod(storage, 'w1')).toBe('battery');
        expect(await readPerpsDepositFeeMethod(storage, 'w2')).toBe('external');
        await forgetPerpsWalletData(storage, 'w1');
        expect(await readPerpsDepositFeeMethod(storage, 'w1')).toBeUndefined();
        expect(await readPerpsDepositFeeMethod(storage, 'w2')).toBe('external');
    });

    it('lists the unreadable copy a journal keeps', async () => {
        const storage = new MemoryStorage();
        await storage.set('perps_pending_journal_w1_mainnet', 'not json');
        await new PerpsPendingJournal(storage, 'w1', 'mainnet').allPending();
        await forgetPerpsWalletData(storage, 'w1');
        expect(storage.storage).toEqual({});
    });
});
