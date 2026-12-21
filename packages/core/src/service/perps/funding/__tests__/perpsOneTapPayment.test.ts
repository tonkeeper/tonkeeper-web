/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import { runPerpsOneTapPayment } from '../perpsOneTapPayment';

interface Cand {
    id: string;
    credit: bigint;
    topUp?: boolean;
    unknownFee?: boolean;
    costsMore?: boolean;
}

class Failure extends Error {
    constructor(readonly kind: string, readonly requote?: Cand) {
        super(kind);
    }
}

const first: Cand = { id: 'first', credit: 100n };

const run = (
    pays: Array<Error | 'ok'>,
    fresh: Cand | Error,
    over: { feeAccepted?: boolean; maxRequotes?: number } = {}
) => {
    const queue = [...pays];
    const paid: string[] = [];
    const pay = vi.fn(async (c: Cand) => {
        paid.push(c.id);
        const step = queue.shift() ?? 'ok';
        if (step !== 'ok') throw step;
        return c.id;
    });
    const fetchFresh = vi.fn(async () => {
        if (fresh instanceof Error) throw fresh;
        return fresh;
    });
    const result = runPerpsOneTapPayment<Cand, string>({
        target: first,
        shownCreditUnits: first.credit,
        feeAccepted: over.feeAccepted ?? false,
        maxRequotes: over.maxRequotes,
        pay,
        errorKind: e => (e instanceof Failure ? e.kind : undefined),
        requotedFrom: e => (e instanceof Failure ? e.requote : undefined),
        fetchFresh,
        creditedUnits: c => c.credit,
        needsTopUp: c => !!c.topUp,
        feeUnknown: c => !!c.unknownFee,
        costsMore: c => !!c.costsMore
    });
    return { result, paid, fetchFresh };
};

describe('runPerpsOneTapPayment', () => {
    it('pays the quote on screen', async () => {
        const { result, paid } = run(['ok'], first);
        expect(await result).toEqual({ kind: 'paid', outcome: 'first' });
        expect(paid).toEqual(['first']);
    });

    it('asks for a new quote after a lapse and pays it in the same tap', async () => {
        const next = { id: 'next', credit: 100n };
        const { result, paid, fetchFresh } = run([new Failure('quoteExpired')], next);
        expect(await result).toEqual({ kind: 'paid', outcome: 'next' });
        expect(fetchFresh).toHaveBeenCalledTimes(1);
        expect(paid).toEqual(['first', 'next']);
    });

    it('pays a stale authorization again on a new quote', async () => {
        const next = { id: 'next', credit: 120n };
        const { result } = run([new Failure('staleAuthorization')], next);
        expect(await result).toEqual({ kind: 'paid', outcome: 'next' });
    });

    it('pays the quote a requoted error carries', async () => {
        const next = { id: 'carried', credit: 100n };
        const { result, paid, fetchFresh } = run([new Failure('requoted', next)], first);
        expect(await result).toEqual({ kind: 'paid', outcome: 'carried' });
        expect(fetchFresh).not.toHaveBeenCalled();
        expect(paid).toEqual(['first', 'carried']);
    });

    it('asks "Price changed" first when the new quote credits less', async () => {
        const next = { id: 'next', credit: 99n };
        const { result, paid } = run([new Failure('quoteExpired')], next);
        expect(await result).toEqual({ kind: 'askPriceChanged', next });
        expect(paid).toEqual(['first']);
    });

    it('waits for a tap when the new quote needs a top-up', async () => {
        const next = { id: 'next', credit: 100n, topUp: true };
        const { result, paid } = run([new Failure('quoteExpired')], next);
        expect(await result).toEqual({ kind: 'waitForTap', next });
        expect(paid).toEqual(['first']);
    });

    it('waits for a tap when the new quote costs more than the one shown', async () => {
        const next = { id: 'next', credit: 120n, costsMore: true };
        const { result, paid } = run([new Failure('quoteExpired')], next);
        expect(await result).toEqual({ kind: 'waitForTap', next });
        expect(paid).toEqual(['first']);
    });

    it('waits for a tap when a requoted error carries a quote that costs more', async () => {
        const next = { id: 'carried', credit: 100n, costsMore: true };
        const { result, paid } = run([new Failure('requoted', next)], first);
        expect(await result).toEqual({ kind: 'waitForTap', next });
        expect(paid).toEqual(['first']);
    });

    it('waits for a tap when the fee is unknown and was not accepted', async () => {
        const next = { id: 'next', credit: 100n, unknownFee: true };
        const { result } = run([new Failure('quoteExpired')], next);
        expect(await result).toEqual({ kind: 'waitForTap', next });
    });

    it('pays an unknown fee the user accepted', async () => {
        const next = { id: 'next', credit: 100n, unknownFee: true };
        const { result } = run([new Failure('quoteExpired')], next, { feeAccepted: true });
        expect(await result).toEqual({ kind: 'paid', outcome: 'next' });
    });

    it('reports a quote that cannot be fetched', async () => {
        const error = new Error('down');
        const { result, paid } = run([new Failure('quoteExpired')], error);
        expect(await result).toEqual({ kind: 'quoteFailed', error });
        expect(paid).toEqual(['first']);
    });

    it('reports an error of any other kind without a new quote', async () => {
        const error = new Failure('rejected');
        const { result, fetchFresh } = run([error], first);
        expect(await result).toEqual({ kind: 'failed', error });
        expect(fetchFresh).not.toHaveBeenCalled();
    });

    it('stops after the requote limit', async () => {
        const next = { id: 'next', credit: 100n };
        const error = new Failure('quoteExpired');
        const { result, paid } = run([error, error, error], next, { maxRequotes: 2 });
        expect(await result).toEqual({ kind: 'failed', error });
        expect(paid).toEqual(['first', 'next', 'next']);
    });
});
