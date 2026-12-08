/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { AppKey } from '../../../../Keys';
import { MemoryStorage } from '../../../../Storage';
import { PerpsPendingJournal } from '../perpsPendingJournal';
import {
    SIGNED_EXPIRY_MARGIN_MS,
    blocksPositionOrders,
    canStillLand,
    signedAutoCloseOf
} from '../perpsPendingModels';
import type { PerpsPendingTradingAction } from '../perpsPendingModels';
import type { PerpsTriggerOrderSummary } from '../perpsTradingModels';

const WALLET = 'w1';
const ENV = 'test';
const KEY = `${AppKey.PERPS_PENDING_JOURNAL}_${WALLET}_${ENV}`;
const NOW = 1_000_000_000_000;

const step = (expiry: number) => ({
    stepId: 's1',
    attemptId: 'a1',
    nonce: 5n,
    transactionExpiryUnixMs: expiry,
    txType: 14,
    txInfo: 'info',
    txHash: 'hash',
    state: 'accepted' as const
});

const operation = (
    operationId: string,
    overrides: Partial<PerpsPendingTradingAction> = {}
): PerpsPendingTradingAction => ({
    operationId,
    createdAtMillis: Date.now(),
    walletId: WALLET,
    marketId: 1,
    side: 'long',
    payload: { kind: 'close' },
    ...overrides
});

const trigger = (
    kind: 'takeProfit' | 'stopLoss',
    clientOrderIndex: bigint,
    triggerPrice: number
): PerpsTriggerOrderSummary => ({
    orderIndex: clientOrderIndex + 1000n,
    clientOrderIndex,
    kind,
    side: 'short',
    triggerPrice,
    baseAmount: 1,
    expiresAtSeconds: 0
});

describe('operation block window', () => {
    it('blocks until the signed transaction expires plus the margin', () => {
        const pending = operation('op', {
            payload: {
                kind: 'sizeChange',
                change: { direction: 'add', baseSizeBefore: 1 }
            } as PerpsPendingTradingAction['payload'],
            orderRefs: [{ role: 'add', clientOrderIndex: 7n }],
            signedSteps: [step(NOW)]
        });
        expect(blocksPositionOrders(pending, NOW + SIGNED_EXPIRY_MARGIN_MS)).toBe(true);
        expect(blocksPositionOrders(pending, NOW + SIGNED_EXPIRY_MARGIN_MS + 1)).toBe(false);
        expect(canStillLand(pending, NOW + SIGNED_EXPIRY_MARGIN_MS + 1)).toBe(false);
    });
});

describe('PerpsPendingJournal reads', () => {
    it('drops one entry whose tagged field is not a number string, and keeps the rest', async () => {
        const storage = new MemoryStorage();
        const good = operation('good', {
            signedSteps: [step(NOW)],
            orderRefs: [{ role: 'close', clientOrderIndex: 9n }]
        });
        const journal = new PerpsPendingJournal(storage, WALLET, ENV);
        await journal.savePendingIfAbsent(good);
        const raw = JSON.parse((await storage.get<string>(KEY)) as string);
        raw.pending.bad = {
            ...operation('bad'),
            payload: {
                kind: 'limitOrderChange',
                change: { orderIndex: { $bigint: 'not a number' }, kind: 'cancel' }
            }
        };
        raw.pending.objectId = {
            ...operation('objectId'),
            payload: {
                kind: 'limitOrderChange',
                change: { orderIndex: { $bigint: '3' }, kind: 'cancel', orderId: { $bigint: '1' } }
            }
        };
        await storage.set(KEY, JSON.stringify(raw));

        const all = await new PerpsPendingJournal(storage, WALLET, ENV).allPending();
        expect(all.map(p => p.operationId)).toEqual(['good']);
        expect(all[0].signedSteps?.[0].nonce).toBe(5n);
        expect(all[0].orderRefs?.[0].clientOrderIndex).toBe(9n);
    });

    it('does not turn an unknown tagged field into a bigint', async () => {
        const storage = new MemoryStorage();
        const journal = new PerpsPendingJournal(storage, WALLET, ENV);
        await journal.savePendingIfAbsent(operation('op'));
        const raw = JSON.parse((await storage.get<string>(KEY)) as string);
        raw.pending.op.note = { $bigint: '1' };
        await storage.set(KEY, JSON.stringify(raw));
        const [read] = await journal.allPending();
        expect((read as unknown as { note: unknown }).note).toEqual({ $bigint: '1' });
    });
});

describe('confirmed TP/SL records', () => {
    it('keys each order by client order index and trigger price', async () => {
        const storage = new MemoryStorage();
        const journal = new PerpsPendingJournal(storage, WALLET, ENV);
        await journal.confirmAutoClose(
            1,
            [
                { role: 'takeProfit', clientOrderIndex: 11n },
                { role: 'stopLoss', clientOrderIndex: 12n },
                { role: 'parent', clientOrderIndex: 10n }
            ],
            { takeProfit: { triggerPrice: 110 }, stopLoss: { triggerPrice: 90 } }
        );
        const raw = JSON.parse((await storage.get<string>(KEY)) as string);
        expect(Object.keys(raw.confirmedAutoClose).sort()).toEqual(['11:110', '12:90']);
    });

    it('renews only what a record names, never an order without a client index', async () => {
        const storage = new MemoryStorage();
        const journal = new PerpsPendingJournal(storage, WALLET, ENV);
        await journal.confirmAutoClose(1, [{ role: 'takeProfit', clientOrderIndex: 11n }], {
            takeProfit: { triggerPrice: 110 }
        });
        const legs = await journal.confirmedAutoCloseLegs();
        expect(signedAutoCloseOf(legs, 1, [trigger('takeProfit', 11n, 110)])).toEqual({
            takeProfit: { triggerPrice: 110 }
        });
        expect(signedAutoCloseOf(legs, 1, [trigger('takeProfit', 21n, 110)])).toBeUndefined();
        expect(signedAutoCloseOf(legs, 1, [trigger('takeProfit', 0n, 110)])).toBeUndefined();
        expect(signedAutoCloseOf(legs, 2, [trigger('takeProfit', 11n, 110)])).toBeUndefined();
    });

    it('deletes records by age', async () => {
        const storage = new MemoryStorage();
        const journal = new PerpsPendingJournal(storage, WALLET, ENV);
        await journal.confirmAutoClose(1, [{ role: 'takeProfit', clientOrderIndex: 11n }], {
            takeProfit: { triggerPrice: 110 }
        });
        await journal.confirmAutoClose(1, [{ role: 'stopLoss', clientOrderIndex: 12n }], {
            stopLoss: { triggerPrice: 90 }
        });
        const raw = JSON.parse((await storage.get<string>(KEY)) as string);
        raw.confirmedAutoClose['11:110'].confirmedAtMillis = Date.now() - 40 * 24 * 3600_000;
        await storage.set(KEY, JSON.stringify(raw));
        await journal.cleanupPending();
        expect((await journal.confirmedAutoCloseLegs()).map(l => l.clientOrderIndex)).toEqual([
            12n
        ]);
    });
});
