/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { AppKey } from '../../../Keys';
import { MemoryStorage } from '../../../Storage';
import type { MultichainActivity } from '../../multichainActivityService';
import { PerpsEventNoticeLedger } from '../perpsEventNotices';

const activity = (assetId: string, blockTimeMs: number): MultichainActivity =>
    ({
        activityType: 'perps.position_closed',
        blockTimeMs,
        status: 'confirmed',
        meta: { perps: { asset_id: assetId, symbol: assetId, side: 'long', reason: 'take_profit' } }
    } as unknown as MultichainActivity);

const ARGS = { nowMillis: 2_000, ownFills: [] };

describe('PerpsEventNoticeLedger', () => {
    it('stores a bounded key for a very long asset id', async () => {
        const storage = new MemoryStorage();
        const ledger = new PerpsEventNoticeLedger(storage, 'w1');
        await ledger.admit([], ARGS);
        await ledger.admit([activity('x'.repeat(100_000), 1_000)], ARGS);
        const stored = storage.storage[`${AppKey.PERPS_EVENT_NOTICES}_w1`] as {
            seen: string[];
        };
        expect(stored.seen).toHaveLength(1);
        expect(stored.seen[0].length).toBeLessThan(300);
    });

    it('still answers when the storage refuses the write', async () => {
        const storage = new MemoryStorage();
        const ledger = new PerpsEventNoticeLedger(storage, 'w1');
        await ledger.admit([], ARGS);
        storage.set = async () => {
            throw new Error('QuotaExceededError');
        };
        const notices = await ledger.admit([activity('BTC', 1_000)], ARGS);
        expect(notices.map(n => n.kind)).toEqual(['takeProfit']);
    });
});
