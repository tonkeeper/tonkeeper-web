/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { Order } from '../../../../perpsApiGenerated';
import { PerpsBackendMapping } from '../perpsBackendMapping';
import { stillAsReviewed } from '../perpsLimitOrderEdit';
import { PerpsPlannerHost } from '../perpsPlannerHost';
import { PerpsReviewDrift } from '../perpsReviewDrift';
import { PerpsTradingError } from '../perpsTradingError';
import type {
    PerpsCloseReview,
    PerpsLimitOrderChangeReview,
    PerpsTriggerOrderSummary
} from '../perpsTradingModels';

const limit = (orderIndex: number, legIndex: number): Order =>
    ({
        orderIndex,
        side: 'long',
        autoClose: { takeProfit: { orderIndex: legIndex, triggerPrice: '110' } }
    } as unknown as Order);

describe('PerpsBackendMapping.autoCloseLeg', () => {
    it('finds a leg under any limit order when no parent is named', () => {
        const orders = [limit(1, 50), limit(2, 50)];
        expect(PerpsBackendMapping.autoCloseLeg(orders, 50n)).toBeDefined();
    });

    it('searches only the legs of the named limit order', () => {
        const orders = [limit(1, 50), limit(2, 60)];
        expect(PerpsBackendMapping.autoCloseLeg(orders, 50n, 2n)).toBeUndefined();
        expect(PerpsBackendMapping.autoCloseLeg(orders, 60n, 2n)?.orderIndex).toBe(60n);
    });
});

const leg = (orderIndex: bigint): PerpsTriggerOrderSummary => ({
    orderIndex,
    clientOrderIndex: 0n,
    kind: 'takeProfit',
    side: 'short',
    triggerPrice: 110,
    baseAmount: 1,
    expiresAtSeconds: 0
});

const review = (
    baseAmount: number,
    legs: readonly PerpsTriggerOrderSummary[]
): PerpsLimitOrderChangeReview => ({
    kind: 'modify',
    limitPrice: 100,
    baseAmount,
    order: {
        id: '',
        orderIndex: 7n,
        clientOrderIndex: 0n,
        side: 'long',
        limitPrice: 100,
        remainingBaseAmount: baseAmount,
        filledBaseAmount: 0,
        expiresAtSeconds: 0,
        isBelowMarketMinimum: false,
        autoCloseLegs: legs
    }
});

describe('stillAsReviewed', () => {
    const removed = [leg(1n)];

    it('accepts the same order, size and legs', () => {
        expect(stillAsReviewed(review(1, removed), review(1, removed), removed)).toBe(true);
    });

    it('refuses a remaining size smaller than the one shown', () => {
        expect(stillAsReviewed(review(1, removed), review(0.6, removed), removed)).toBe(false);
    });

    it('refuses another leg key', () => {
        expect(stillAsReviewed(review(1, removed), review(1, [leg(2n)]), removed)).toBe(false);
    });
});

describe('PerpsPlannerHost.execute', () => {
    it('refuses a plan that needs to be prepared again and does not plan again', async () => {
        let planned = 0;
        const host = Object.create(PerpsPlannerHost.prototype) as PerpsPlannerHost;
        Object.assign(host, {
            verdict: () => ({ kind: 'requiresPrepare', reason: 'stale' }),
            plan: async () => {
                planned += 1;
            },
            prepare: () => {
                planned += 1;
            }
        });
        const trade = {
            intent: {},
            context: {},
            plan: { steps: [{ stepId: 'step' }] }
        };
        await expect(host.execute(trade as never, {} as never, {} as never)).rejects.toMatchObject({
            kind: 'stalePreparedTransaction'
        } satisfies Partial<PerpsTradingError>);
        expect(planned).toBe(0);
    });
});

describe('PerpsReviewDrift.close', () => {
    const shown: PerpsCloseReview = {
        symbol: 'ETH',
        side: 'long',
        leverage: 20,
        marginUsd: 1000,
        notionalUsd: 20000,
        baseSize: 10,
        estimatedFeeUsd: 5,
        feeRatePercent: 0.025,
        estimatedPnlUsd: 500,
        estimatedReceiveUsd: 1500,
        worstPrice: 2000
    };

    it('refuses a payout that fell by a large share of the margin', () => {
        const signed = {
            ...shown,
            notionalUsd: 19620,
            estimatedPnlUsd: 120,
            estimatedReceiveUsd: 1120
        };
        expect(PerpsReviewDrift.close(shown, signed)).toBe(false);
    });

    it('accepts the same close', () => {
        expect(PerpsReviewDrift.close(shown, { ...shown })).toBe(true);
    });
});
