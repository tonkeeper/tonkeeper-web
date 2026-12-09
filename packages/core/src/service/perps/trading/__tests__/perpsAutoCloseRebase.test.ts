/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryStorage } from '../../../../Storage';
import { PerpsAutoCloseRebase } from '../perpsAutoCloseRebase';
import type { PerpsRebaseDeps } from '../perpsAutoCloseRebase';
import type { PerpsAutoCloseChangeIntent } from '../perpsChainIntents';
import { PerpsPendingJournal } from '../perpsPendingJournal';
import { isBackgroundCorrection } from '../perpsPendingModels';
import type { PerpsPendingTradingAction } from '../perpsPendingModels';
import type { PerpsMarketContext, PerpsRestingOrder } from '../perpsPlannerModels';
import { PerpsTradingError } from '../perpsTradingError';
import { signingContext } from '../perpsTradingPlans';
import type { PerpsSubmitResult } from '../perpsTradingSubmit';

vi.mock('../perpsTradingPlans', () => ({ signingContext: vi.fn() }));

const DAY_MS = 24 * 60 * 60 * 1000;
const MARKET = 1;
const ENTRY = 'entry';
const LEVERAGE = 10;

/** Long 1.0000 at 10x: the review assumed an entry of 100, the fill averaged 101. */
const TP_ORIGINAL = 104;
const SL_ORIGINAL = 98;
const TP_TARGET = 105.04;
const SL_TARGET = 98.98;

const restingLeg = (
    category: 'TakeProfit' | 'StopLoss',
    clientOrderIndex: bigint,
    price: number
): PerpsRestingOrder =>
    ({
        orderIndex: clientOrderIndex + 900n,
        clientOrderIndex,
        side: 'Short',
        category,
        reduceOnly: true,
        positionTied: true,
        remainingBaseAmount: 0n,
        triggerPrice: BigInt(Math.round(price * 100)),
        expiryUnixMs: BigInt(Date.now() + 20 * DAY_MS)
    } as unknown as PerpsRestingOrder);

let resting: { takeProfit: number; stopLoss: number };

const context = (): PerpsMarketContext =>
    ({
        rules: { scale: { priceDecimals: 2, baseDecimals: 4 }, priceTick: 1n },
        entryPrice: 101,
        accountSnapshot: {
            position: {
                kind: 'Present',
                positionId: '1',
                side: 'Long',
                baseAmount: 10000n
            },
            marginSettings: { kind: 'Known', mode: 0, initialMarginBps: 1000 },
            restingOrders: [
                restingLeg('TakeProfit', 11n, resting.takeProfit),
                restingLeg('StopLoss', 12n, resting.stopLoss)
            ]
        }
    } as unknown as PerpsMarketContext);

const rebase = (
    role: 'takeProfit' | 'stopLoss',
    clientOrderIndex: bigint,
    originalTriggerPrice: number,
    roiPercent: number
): PerpsPendingTradingAction => ({
    operationId: `${ENTRY}/rebase/${role}`,
    createdAtMillis: Date.now(),
    walletId: 'wallet',
    marketId: MARKET,
    side: 'long',
    payload: {
        kind: 'autoCloseRebase',
        rebase: {
            parentOperationId: ENTRY,
            parentClientOrderIndex: 10n,
            originalTriggerPrice,
            roiPercent,
            leverage: LEVERAGE
        }
    },
    expiresAtMillis: Date.now() + DAY_MS,
    orderRefs: [{ role, clientOrderIndex }]
});

const takeProfitRebase = () => rebase('takeProfit', 11n, TP_ORIGINAL, 40);
const stopLossRebase = () => rebase('stopLoss', 12n, SL_ORIGINAL, -20);

const autoCloseChange = (
    operationId: string,
    signedSteps: PerpsPendingTradingAction['signedSteps'] = []
): PerpsPendingTradingAction => ({
    operationId,
    createdAtMillis: Date.now(),
    walletId: 'wallet',
    marketId: MARKET,
    side: 'long',
    payload: {
        kind: 'autoCloseChange',
        change: { restingOrderIndexes: [11n, 12n], correctsEntry: true }
    },
    expiresAtMillis: Date.now() + DAY_MS,
    signedSteps
});

const signedStep = (state: 'signed' | 'accepted' | 'unknown') => ({
    stepId: 'step',
    attemptId: 'attempt',
    nonce: 1n,
    transactionExpiryUnixMs: Date.now() + 10 * 60 * 1000,
    txType: 28,
    txInfo: '{}',
    txHash: '0x',
    state
});

let journal: PerpsPendingJournal;
let deps: PerpsRebaseDeps;

const journalIds = async () =>
    (await journal.allPending()).map(pending => pending.operationId).sort();

const replacement = (
    answer: (admit: () => Promise<void>) => Promise<PerpsSubmitResult>,
    prepare: (intent: PerpsAutoCloseChangeIntent) => Promise<PerpsAutoCloseChangeIntent> = async (
        intent: PerpsAutoCloseChangeIntent
    ) => intent
) => ({
    prepare: vi.fn(prepare),
    submit: vi.fn((_prepared: PerpsAutoCloseChangeIntent, admit: () => Promise<void>) =>
        answer(admit)
    )
});

const submitted = async (admit: () => Promise<void>): Promise<PerpsSubmitResult> => {
    await admit();
    return { kind: 'submitted', pending: autoCloseChange('change', [signedStep('accepted')]) };
};

beforeEach(async () => {
    resting = { takeProfit: TP_ORIGINAL, stopLoss: SL_ORIGINAL };
    vi.mocked(signingContext).mockImplementation(async () => context());
    journal = new PerpsPendingJournal(new MemoryStorage(), 'wallet', 'test');
    deps = {
        walletId: 'wallet',
        journal,
        serverClock: {
            sync: async () => undefined,
            signingNowMs: (now?: number) => now ?? Date.now()
        },
        session: async () => ({ accountIndex: 7n, apiKeyIndex: 2 }),
        api: {
            positions: {
                getPositionState: async () => ({
                    marketIndex: MARKET,
                    open: null,
                    lastClosed: null,
                    orders: [{ orderIndex: 5, status: 'filled', filledBase: '1' }]
                })
            }
        }
    } as unknown as PerpsRebaseDeps;
});

describe('PerpsAutoCloseRebase.replaceLegs', () => {
    it('replaces both legs of a filled entry in one change at the actual entry', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        await journal.savePendingIfAbsent(stopLossRebase());
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.prepare).toHaveBeenCalledTimes(1);
        const intent = service.prepare.mock.calls[0][0];
        expect(intent.marketId).toBe(MARKET);
        expect(intent.correctsEntry).toBe(true);
        expect(intent.target.takeProfit?.triggerPrice).toBeCloseTo(TP_TARGET, 9);
        expect(intent.target.stopLoss?.triggerPrice).toBeCloseTo(SL_TARGET, 9);
        expect(await journalIds()).toEqual([]);
    });

    it('places a leg set by price again at its own price', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        const intent = service.prepare.mock.calls[0][0];
        expect(intent.target.takeProfit?.triggerPrice).toBeCloseTo(TP_TARGET, 9);
        expect(intent.target.stopLoss?.triggerPrice).toBeCloseTo(SL_ORIGINAL, 9);
    });

    it('signs nothing while the entry is still journalled', async () => {
        await journal.savePendingIfAbsent({
            ...autoCloseChange(ENTRY),
            payload: { kind: 'open' }
        });
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
        expect(await journalIds()).toEqual([ENTRY, `${ENTRY}/rebase/takeProfit`]);
    });

    it('waits while an Auto Close change of the market can still land', async () => {
        await journal.savePendingIfAbsent(autoCloseChange('user-edit', [signedStep('unknown')]));
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
        expect(await journalIds()).toContain(`${ENTRY}/rebase/takeProfit`);
    });

    it('holds the whole entry back while one of its legs is unconfirmed', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        await journal.savePendingIfAbsent(stopLossRebase());
        vi.mocked(signingContext).mockImplementation(async () => {
            const read = context();
            return {
                ...read,
                accountSnapshot: {
                    ...read.accountSnapshot,
                    restingOrders: read.accountSnapshot.restingOrders.filter(
                        order => order.category === 'TakeProfit'
                    )
                }
            };
        });
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
        expect(await journalIds()).toHaveLength(2);
    });

    it('drops the correction of a leg moved since the entry', async () => {
        resting = { takeProfit: 106, stopLoss: SL_ORIGINAL };
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
        expect(await journalIds()).toEqual([]);
    });

    it('keeps the correction when the change failed before anything was signed', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(async admit => {
            await admit();
            const change = autoCloseChange('change');
            await journal.savePendingIfAbsent(change);
            return { kind: 'submitUnknown', pending: change };
        });

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(await journalIds()).toEqual([`${ENTRY}/rebase/takeProfit`]);
    });

    it('never signs a correction twice', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(async admit => {
            await admit();
            return {
                kind: 'failed',
                error: new PerpsTradingError('serverRejected'),
                signed: true
            };
        });

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(await journalIds()).toEqual([]);
    });

    it('tries again next pass after a failure that may pass', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(async () => ({
            kind: 'failed',
            error: new PerpsTradingError('offline')
        }));

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(await journalIds()).toEqual([`${ENTRY}/rebase/takeProfit`]);
    });

    it('drops the correction the venue can no longer take', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        const service = replacement(submitted, async () => {
            throw new PerpsTradingError('nothingToChange');
        });

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(service.submit).not.toHaveBeenCalled();
        expect(await journalIds()).toEqual([]);
    });

    it('refuses in the lane a leg that moved after the change was prepared', async () => {
        await journal.savePendingIfAbsent(takeProfitRebase());
        let refusal: unknown;
        const service = replacement(async admit => {
            resting = { takeProfit: 106, stopLoss: SL_ORIGINAL };
            refusal = await admit().catch(e => e);
            return { kind: 'failed', error: refusal as PerpsTradingError };
        });

        await PerpsAutoCloseRebase.replaceLegs(deps, service);

        expect(refusal).toBeInstanceOf(PerpsTradingError);
        expect((refusal as PerpsTradingError).kind).toBe('stalePreparedTransaction');
    });
});

describe('isBackgroundCorrection', () => {
    it('marks the corrections and their changes, not a user edit', () => {
        const userEdit = autoCloseChange('user-edit');
        expect(isBackgroundCorrection(takeProfitRebase())).toBe(true);
        expect(isBackgroundCorrection(autoCloseChange('change'))).toBe(true);
        expect(
            isBackgroundCorrection({
                ...userEdit,
                payload: { kind: 'autoCloseChange', change: { restingOrderIndexes: [] } }
            })
        ).toBe(false);
    });
});

describe('PerpsAutoCloseRebase.cancelLeftovers', () => {
    /** A replace of legs 11/12 whose new legs 21/22 were placed before the run stopped. */
    const cutShort = (
        state: 'signed' | 'accepted' | 'unknown',
        expiresInMs: number
    ): PerpsPendingTradingAction => ({
        ...autoCloseChange('cut-short', [
            { ...signedStep(state), transactionExpiryUnixMs: Date.now() + expiresInMs }
        ]),
        orderRefs: [
            { role: 'takeProfit', clientOrderIndex: 21n },
            { role: 'stopLoss', clientOrderIndex: 22n }
        ]
    });
    const EXPIRED = -60 * 60 * 1000;

    it('cancels the legs the change replaced once no step can land', async () => {
        await journal.savePendingIfAbsent(cutShort('unknown', EXPIRED));
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.cancelLeftovers(deps, service);

        expect(service.prepare).toHaveBeenCalledTimes(1);
        const intent = service.prepare.mock.calls[0][0];
        expect(intent.marketId).toBe(MARKET);
        expect(intent.leftovers).toEqual({ keeps: [21n, 22n], drops: [11n, 12n] });
        expect(intent.correctsEntry).toBe(true);
    });

    it('waits while a step of the change can still land', async () => {
        await journal.savePendingIfAbsent(cutShort('unknown', 10 * 60 * 1000));
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.cancelLeftovers(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
    });

    it('leaves a step that was never sent to recovery', async () => {
        await journal.savePendingIfAbsent(cutShort('signed', EXPIRED));
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.cancelLeftovers(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
    });

    it('does nothing for a change that placed no legs', async () => {
        await journal.savePendingIfAbsent(
            autoCloseChange('clear', [{ ...signedStep('unknown'), transactionExpiryUnixMs: 0 }])
        );
        const service = replacement(submitted);

        await PerpsAutoCloseRebase.cancelLeftovers(deps, service);

        expect(service.prepare).not.toHaveBeenCalled();
    });

    it('never throws when the new legs do not rest yet', async () => {
        await journal.savePendingIfAbsent(cutShort('accepted', EXPIRED));
        const service = replacement(submitted, async () => {
            throw new PerpsTradingError('stalePreparedTransaction');
        });

        await expect(PerpsAutoCloseRebase.cancelLeftovers(deps, service)).resolves.toBeUndefined();
        expect(service.submit).not.toHaveBeenCalled();
    });
});
