/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../../chains/chainkitLoader', () => ({
    chainkit: vi.fn(),
    loadChainkit: vi.fn()
}));

import { perpsServerClock } from '../../trading/perpsServerClock';
import { payPerpsDeposit, PerpsDepositPayment } from '../perpsDepositService';
import { PerpsOperationError } from '../perpsOperationSender';

// Signing needs a known server time; the tests sign on the device clock.
perpsServerClock.record(new Date());

const paymentWith = (extra: Partial<PerpsDepositPayment>): PerpsDepositPayment =>
    ({
        walletId: 'wallet-1',
        mnemonic: [],
        ensureBinding: vi.fn(async () => undefined),
        review: {
            expiresAtMs: perpsServerClock.signingNowMs() + 60_000,
            networkFeeUnits: undefined,
            feeUnknownUntilApproved: false
        },
        ...extra
    } as unknown as PerpsDepositPayment);

const kindOf = async (payment: PerpsDepositPayment): Promise<string | undefined> => {
    try {
        await payPerpsDeposit(payment);
    } catch (e) {
        if (e instanceof PerpsOperationError) return e.kind;
        throw e;
    }
    return undefined;
};

describe('payPerpsDeposit with an unknown network fee', () => {
    it('refuses with feeUnavailable', async () => {
        expect(await kindOf(paymentWith({}))).toBe('feeUnavailable');
    });

    it('refuses an unknown fee that is not the approval case, even if acknowledged', async () => {
        expect(await kindOf(paymentWith({ acceptUnknownFee: true }))).toBe('feeUnavailable');
    });

    it('refuses the approval case until the user acknowledged it', async () => {
        const review = {
            expiresAtMs: perpsServerClock.signingNowMs() + 60_000,
            networkFeeUnits: undefined,
            feeUnknownUntilApproved: true
        } as unknown as PerpsDepositPayment['review'];
        expect(await kindOf(paymentWith({ review }))).toBe('feeUnavailable');
    });
});

describe('payPerpsDeposit paid through the relayer', () => {
    it('does not ask for the coin fee the relayer pays', async () => {
        const error = await payPerpsDeposit(
            paymentWith({ relayed: { send: vi.fn(async () => ({})) } })
        ).catch((e: unknown) => e);
        expect(error).not.toBeInstanceOf(PerpsOperationError);
    });
});
