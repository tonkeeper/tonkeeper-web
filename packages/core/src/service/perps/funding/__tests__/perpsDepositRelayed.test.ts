/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../chains/chainkitLoader', () => ({
    chainkit: vi.fn(),
    loadChainkit: vi.fn()
}));
vi.mock('../perpsDepositFeeMethod', async importOriginal => ({
    ...(await importOriginal<typeof import('../perpsDepositFeeMethod')>()),
    perpsDepositRelayCalls: vi.fn(),
    perpsDepositBatteryRoute: vi.fn(() => undefined)
}));
vi.mock('../perpsDepositRequote', async importOriginal => ({
    ...(await importOriginal<typeof import('../perpsDepositRequote')>()),
    journaledDepositMatchesQuote: vi.fn(() => true)
}));

import { PerpsBatteryRelayError } from '../perpsDepositFeeMethod';
import { EvmGaslessError } from '../../../evm-gasless/evmGaslessRelayer';
import { perpsDepositBatteryRoute, perpsDepositRelayCalls } from '../perpsDepositFeeMethod';
import { journaledDepositMatchesQuote } from '../perpsDepositRequote';
import { PerpsDepositPayment, PerpsDepositServiceError, sendRelayed } from '../perpsDepositService';
import type { PerpsPendingDeposit } from '../perpsFundingJournal';
import { PerpsSignedStep } from '../perpsOperationSender';

const calls = [{ kind: 'swap' }] as unknown as NonNullable<
    ReturnType<typeof perpsDepositRelayCalls>
>;

let deposit: PerpsPendingDeposit;

const makeDeposit = (steps: PerpsSignedStep[] = []): PerpsPendingDeposit =>
    ({
        operationId: 'op',
        registration: { present: true },
        transmission: {
            payloadsJson: JSON.stringify([{ id: 'approve' }, { id: 'main' }]),
            steps
        }
    } as unknown as PerpsPendingDeposit);

const journal = {
    persistStep: vi.fn(async (_id: string, step: PerpsSignedStep) => {
        const steps = deposit.transmission.steps.filter(s => s.payloadId !== step.payloadId);
        deposit = {
            ...deposit,
            transmission: { ...deposit.transmission, steps: [...steps, step] }
        };
        return deposit;
    }),
    update: vi.fn(async (_id: string, fn: (d: PerpsPendingDeposit) => PerpsPendingDeposit) => {
        deposit = fn(deposit);
        return deposit;
    })
};

const paymentWith = (send: () => Promise<{ hash?: string }>, registering?: unknown) =>
    ({
        journal,
        api: {},
        review: { quote: {}, registering },
        relayed: { send }
    } as unknown as PerpsDepositPayment);

const run = (send: () => Promise<{ hash?: string }>) => {
    const payment = paymentWith(send);
    return sendRelayed(payment, payment.relayed!, deposit);
};

const step = (id: string) => deposit.transmission.steps.find(s => s.payloadId === id);

beforeEach(() => {
    deposit = makeDeposit();
    vi.mocked(perpsDepositRelayCalls).mockReturnValue(calls);
    vi.mocked(perpsDepositBatteryRoute).mockReturnValue(undefined);
    vi.mocked(journaledDepositMatchesQuote).mockReturnValue(true);
});

describe('sendRelayed', () => {
    it('acknowledges every step and keeps the hash on the main one', async () => {
        await run(async () => ({ hash: '0xabc' }));
        expect(step('approve')).toMatchObject({ acknowledged: true, relayed: true });
        expect(step('approve')?.hash).toBeUndefined();
        expect(step('main')).toMatchObject({ acknowledged: true, hash: '0xabc', relayed: true });
    });

    it('acknowledges the steps without a hash when the relayer names none', async () => {
        await run(async () => ({}));
        expect(step('main')).toMatchObject({ acknowledged: true });
        expect(step('main')?.hash).toBeUndefined();
    });

    it('keeps the steps acknowledged when the relayer may have broadcast', async () => {
        const error = new EvmGaslessError('final', 'lost', undefined, true);
        await expect(run(() => Promise.reject(error))).rejects.toBe(error);
        expect(step('main')).toMatchObject({ broadcastAttempted: true, acknowledged: true });
    });

    it('clears the steps when the relayer refused before the broadcast', async () => {
        const error = new EvmGaslessError('rejected', 'refused', undefined, false);
        await expect(run(() => Promise.reject(error))).rejects.toBe(error);
        expect(deposit.transmission.steps).toEqual([]);
    });

    it('clears the steps on a plain error, which can only come before the broadcast', async () => {
        const error = new Error('502 bad gateway');
        await expect(run(() => Promise.reject(error))).rejects.toBe(error);
        expect(deposit.transmission.steps).toEqual([]);
    });

    it('maps insufficient_funds to an insufficientFunds operation error', async () => {
        const error = new EvmGaslessError('rejected', 'short', 'insufficient_funds', false);
        await expect(run(() => Promise.reject(error))).rejects.toMatchObject({
            kind: 'insufficientFunds'
        });
    });

    it('keeps the steps of a Battery send that may be out, and drops those of one that is not', async () => {
        const failure = new Error('timeout');
        await expect(
            run(() => Promise.reject(new PerpsBatteryRelayError(failure, true)))
        ).rejects.toBe(failure);
        expect(step('main')).toMatchObject({ acknowledged: true });

        deposit = makeDeposit();
        await expect(
            run(() => Promise.reject(new PerpsBatteryRelayError(failure, false)))
        ).rejects.toBe(failure);
        expect(deposit.transmission.steps).toEqual([]);
    });

    it('sends a Battery route when the quote has no EVM calls', async () => {
        const route = { kind: 'tron', recipient: 'T', amountUnits: 1n } as const;
        vi.mocked(perpsDepositRelayCalls).mockReturnValue(undefined);
        vi.mocked(perpsDepositBatteryRoute).mockReturnValue(route);
        const send = vi.fn(async () => ({ hash: 'tx' }));
        await run(send);
        expect(send).toHaveBeenCalledWith(route);
        expect(step('main')).toMatchObject({ acknowledged: true, hash: 'tx' });
    });

    it('refuses a quote the relayer cannot carry', async () => {
        vi.mocked(perpsDepositRelayCalls).mockReturnValue(undefined);
        const send = vi.fn(async () => ({}));
        await expect(run(send)).rejects.toBeInstanceOf(PerpsDepositServiceError);
        expect(send).not.toHaveBeenCalled();
    });

    it('refuses a key registration and a deposit that is not the quoted one', async () => {
        const send = vi.fn(async () => ({}));
        const registering = paymentWith(send, {});
        await expect(sendRelayed(registering, registering.relayed!, deposit)).rejects.toMatchObject(
            { kind: 'relayUnavailable' }
        );
        vi.mocked(journaledDepositMatchesQuote).mockReturnValue(false);
        await expect(run(send)).rejects.toMatchObject({ kind: 'relayUnavailable' });
        expect(send).not.toHaveBeenCalled();
    });

    it('does not send twice when a step may be out', async () => {
        deposit = makeDeposit([
            {
                payloadId: 'main',
                nonce: '0',
                data: '0x',
                acknowledged: false,
                broadcastAttempted: true,
                relayed: true
            }
        ]);
        const send = vi.fn(async () => ({}));
        await expect(run(send)).rejects.toMatchObject({ kind: 'broadcastFailed' });
        expect(send).not.toHaveBeenCalled();
    });
});
