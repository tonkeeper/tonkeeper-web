/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { PerpsAutoCloseChangePlanner } from '../perpsAutoCloseChange';
import { PerpsReviewDrift } from '../perpsReviewDrift';
import { PerpsTradingError } from '../perpsTradingError';
import type { PerpsCancelledTrigger, PerpsTriggerOrderSummary } from '../perpsTradingModels';

const order = (
    kind: PerpsTriggerOrderSummary['kind'],
    orderIndex: bigint,
    triggerPrice: number
): PerpsTriggerOrderSummary => ({
    orderIndex,
    clientOrderIndex: 0n,
    kind,
    side: 'short',
    triggerPrice,
    baseAmount: 1,
    expiresAtSeconds: 0
});

const cancelled = (kind: PerpsCancelledTrigger['kind'], key: bigint): PerpsCancelledTrigger => ({
    kind,
    triggerPrice: 100,
    baseAmount: 1,
    key
});

describe('PerpsAutoCloseChangePlanner.plan', () => {
    const target = { takeProfit: { triggerPrice: 120 } };

    it('lists the one order of each kind it cancels', () => {
        const plan = PerpsAutoCloseChangePlanner.plan(target, [
            order('takeProfit', 1n, 110),
            order('stopLoss', 2n, 90)
        ]);
        expect(plan.kind).toBe('replace');
        if (plan.kind !== 'replace') return;
        expect(plan.cancelled.map(c => [c.kind, c.triggerPrice, c.key])).toEqual([
            ['takeProfit', 110, 1n],
            ['stopLoss', 90, 2n]
        ]);
    });

    it('refuses two orders of one kind and names both', () => {
        try {
            PerpsAutoCloseChangePlanner.plan(target, [
                order('takeProfit', 1n, 110),
                order('takeProfit', 3n, 130)
            ]);
            expect.unreachable();
        } catch (e) {
            expect((e as PerpsTradingError).kind).toBe('duplicateTriggerOrders');
            expect((e as PerpsTradingError).triggerOrders?.map(o => o.key)).toEqual([1n, 3n]);
        }
    });

    it('takes the first of two for an unattended change', () => {
        const plan = PerpsAutoCloseChangePlanner.plan(
            target,
            [order('takeProfit', 1n, 110), order('takeProfit', 3n, 130)],
            false,
            true
        );
        expect(plan.kind === 'replace' && plan.stale.takeProfit).toBe(1n);
    });
});

describe('PerpsReviewDrift.sameCancelled', () => {
    it('treats no list and an empty list alike', () => {
        expect(PerpsReviewDrift.sameCancelled(undefined, [])).toBe(true);
    });

    it('accepts the same orders in another order', () => {
        expect(
            PerpsReviewDrift.sameCancelled(
                [cancelled('takeProfit', 1n), cancelled('stopLoss', 2n)],
                [cancelled('stopLoss', 2n), cancelled('takeProfit', 1n)]
            )
        ).toBe(true);
    });

    it('refuses another key for the same kind', () => {
        expect(
            PerpsReviewDrift.sameCancelled(
                [cancelled('takeProfit', 1n)],
                [cancelled('takeProfit', 9n)]
            )
        ).toBe(false);
    });

    it('refuses an order that was not shown', () => {
        expect(PerpsReviewDrift.sameCancelled([], [cancelled('stopLoss', 2n)])).toBe(false);
    });
});

describe('PerpsReviewDrift.sameAmount', () => {
    it('signs an equal size and refuses a smaller one', () => {
        expect(PerpsReviewDrift.sameAmount(0.5, 0.5)).toBe(true);
        expect(PerpsReviewDrift.sameAmount(0.5, 0.49999)).toBe(false);
    });
});
