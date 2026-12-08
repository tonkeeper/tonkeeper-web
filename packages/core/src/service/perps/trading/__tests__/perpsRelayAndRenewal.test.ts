/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryStorage } from '../../../../Storage';
import { PerpsApiError } from '../../perpsApi';
import { PerpsExecutionRelay } from '../perpsExecutionRelay';
import type { PerpsSubmitLane } from '../perpsSubmitLane';
import { PerpsPendingJournal } from '../perpsPendingJournal';
import type { PerpsPendingTradingAction } from '../perpsPendingModels';
import { PerpsTradingError } from '../perpsTradingError';
import { reconcilePerpsPending } from '../perpsTradingReconcile';
import type { PerpsReconcileDeps } from '../perpsTradingReconcile';
import { PerpsTradingService } from '../perpsTradingService';
import type { PerpsTradingServiceDeps } from '../perpsTradingService';
import { signingContext } from '../perpsTradingPlans';

vi.mock('../../../../chains/chainkitLoader', () => ({
    chainkit: () => ({
        PerpsSubmission: {
            Companion: {
                accepted: () => ({ answer: 'accepted' }),
                resignRequired: () => ({ answer: 'resignRequired' }),
                failed: (kind: string, message: string) => ({ answer: 'failed', kind, message })
            }
        }
    })
}));
vi.mock('../perpsTradingPlans', () => ({ signingContext: vi.fn() }));
vi.mock('../perpsTradingReads', () => ({
    loadPositionState: vi.fn(async () => ({
        marketIndex: 1,
        open: null,
        lastClosed: null,
        orders: []
    })),
    loadAccountSnapshot: vi.fn(async () => ({ positions: [] })),
    loadTradingScreen: vi.fn(),
    restingTriggerOrders: vi.fn(),
    perpsOrdersKnown: vi.fn(async () => false)
}));

const WALLET = 'w1';
const NOW = 1_000_000_000_000;

const notApproved = () =>
    new PerpsTradingError(
        'unknown',
        'not approved',
        new PerpsApiError(400, {
            code: 'bad_request',
            message: 'x',
            retryable: false,
            details: { reason: 'integrator_not_approved' }
        } as never)
    );

const signedStep = (state: 'signed' | 'accepted' | 'unknown', expiry: number) => ({
    stepId: 's1',
    attemptId: 'a1',
    nonce: 5n,
    transactionExpiryUnixMs: expiry,
    txType: 14,
    txInfo: 'info',
    txHash: 'hash',
    state
});

const sizeChange = (
    expiry: number,
    overrides: Partial<PerpsPendingTradingAction> = {}
): PerpsPendingTradingAction => ({
    operationId: 'op',
    createdAtMillis: NOW,
    walletId: WALLET,
    marketId: 1,
    side: 'long',
    payload: {
        kind: 'sizeChange',
        change: { direction: 'add', baseSizeBefore: 1, expectedBaseDelta: 1 }
    },
    orderRefs: [{ role: 'add', clientOrderIndex: 7n }],
    signedSteps: [signedStep('unknown', expiry)],
    ...overrides
});

describe('PerpsExecutionRelay integrator approval', () => {
    const makeLane = (send: () => Promise<void>) => {
        const lane = {
            send: vi.fn(send),
            nextNonce: vi.fn(),
            resyncNonce: vi.fn(async () => undefined),
            reuseNonce: vi.fn(),
            returnUnconsumedNonce: vi.fn(),
            forgetNonce: vi.fn()
        };
        return lane;
    };
    const step = signedStep('signed', NOW) as never;

    it('asks for the same step again with the same nonce when no approval was sent', async () => {
        const lane = makeLane(async () => {
            throw notApproved();
        });
        const journal = vi.fn(async () => undefined);
        const refresh = vi.fn(async () => false);
        const relay = new PerpsExecutionRelay(
            lane as unknown as PerpsSubmitLane,
            journal,
            () => 0n,
            refresh
        );

        const first = await relay.submit(step);
        await relay.resyncNonce({} as never);

        expect(first).toEqual({ answer: 'resignRequired' });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(lane.reuseNonce).toHaveBeenCalledWith(5n);
        expect(lane.resyncNonce).not.toHaveBeenCalled();
        expect(journal).not.toHaveBeenCalled();
        expect(relay.sendRefused).toBe(false);
    });

    it('reads the venue nonce again after an approval took the unused nonce', async () => {
        const lane = makeLane(async () => {
            throw notApproved();
        });
        const relay = new PerpsExecutionRelay(
            lane as unknown as PerpsSubmitLane,
            vi.fn(async () => undefined),
            () => 0n,
            vi.fn(async () => true),
            vi.fn(async () => false)
        );

        const first = await relay.submit(step);
        await relay.resyncNonce({} as never);

        expect(first).toEqual({ answer: 'resignRequired' });
        expect(lane.reuseNonce).not.toHaveBeenCalled();
        expect(lane.resyncNonce).toHaveBeenCalledTimes(1);
    });

    it('does not sign again after an approval while the first order may be on the venue', async () => {
        const lane = makeLane(async () => {
            throw notApproved();
        });
        const journal = vi.fn(async () => undefined);
        const relay = new PerpsExecutionRelay(
            lane as unknown as PerpsSubmitLane,
            journal,
            () => 0n,
            vi.fn(async () => true),
            vi.fn(async () => true)
        );

        const answer = await relay.submit(step);

        expect(answer).toMatchObject({ answer: 'failed' });
        expect(journal).toHaveBeenCalledWith(step, 'unknown');
        expect(lane.forgetNonce).toHaveBeenCalled();
    });

    it('does not sign a third time when the same step is refused again', async () => {
        const lane = makeLane(async () => {
            throw notApproved();
        });
        const refresh = vi.fn(async () => false);
        const relay = new PerpsExecutionRelay(
            lane as unknown as PerpsSubmitLane,
            vi.fn(async () => undefined),
            () => 0n,
            refresh
        );

        await relay.submit(step);
        const second = await relay.submit(step);

        expect(second).toMatchObject({ answer: 'failed' });
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(relay.integratorNotApproved).toBe(true);
    });

    it('fails and gives the nonce back when the renewal fails', async () => {
        const lane = makeLane(async () => {
            throw notApproved();
        });
        const relay = new PerpsExecutionRelay(
            lane as unknown as PerpsSubmitLane,
            vi.fn(async () => undefined),
            () => 0n,
            async () => {
                throw new PerpsTradingError('authExpired', 'locked');
            }
        );

        const answer = await relay.submit(step);

        expect(answer).toMatchObject({ answer: 'failed' });
        expect(lane.returnUnconsumedNonce).toHaveBeenCalledWith(5n);
        expect(lane.reuseNonce).not.toHaveBeenCalled();
        expect(relay.sendRefused).toBe(true);
    });
});

describe('size change reconcile', () => {
    const deps = (journal: PerpsPendingJournal, nowMs: number) =>
        ({
            walletId: WALLET,
            journal,
            serverClock: {
                sync: async () => undefined,
                signingNowMs: () => nowMs,
                serverNowMs: () => nowMs
            }
        } as unknown as PerpsReconcileDeps);

    it('settles an unsent order as not sent once its transaction has expired', async () => {
        const journal = new PerpsPendingJournal(new MemoryStorage(), WALLET, 'test');
        const pending = sizeChange(NOW);
        await journal.savePendingIfAbsent(pending);

        const result = await reconcilePerpsPending(deps(journal, NOW + 120_000), pending);

        expect(result).toEqual({ failed: expect.any(PerpsTradingError) });
        expect((result as { failed: PerpsTradingError }).failed.kind).toBe(
            'stalePreparedTransaction'
        );
        expect(await journal.allPending()).toEqual([]);
    });

    it('keeps the order while its transaction can still land', async () => {
        const journal = new PerpsPendingJournal(new MemoryStorage(), WALLET, 'test');
        const pending = sizeChange(NOW);
        await journal.savePendingIfAbsent(pending);

        const result = await reconcilePerpsPending(deps(journal, NOW + 1_000), pending);

        expect(result).toBe('pending');
        expect(await journal.allPending()).toHaveLength(1);
    });
});

describe('renewExpiringAutoClose', () => {
    beforeEach(() => {
        vi.mocked(signingContext).mockReset();
        vi.mocked(signingContext).mockRejectedValue(new Error('read failed'));
    });

    it('skips a market with an operation that can still land, and reads the others', async () => {
        const journal = new PerpsPendingJournal(new MemoryStorage(), WALLET, 'test');
        await journal.savePendingIfAbsent(sizeChange(Date.now() + 600_000));
        const service = new PerpsTradingService({
            walletId: WALLET,
            journal,
            serverClock: { sync: async () => undefined, signingNowMs: () => Date.now() },
            session: async () => ({ accountIndex: 1n, apiKeyIndex: 1 })
        } as unknown as PerpsTradingServiceDeps);

        const settled = await service.renewExpiringAutoClose([1, 2]);

        expect(settled).toBe(false);
        expect(signingContext).toHaveBeenCalledTimes(1);
        expect(vi.mocked(signingContext).mock.calls[0][2]).toBe(2);
    });
});
