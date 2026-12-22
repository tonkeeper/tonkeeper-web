/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import { isSwapFeeRepriced, reserveMainGas, resolveSwapFee } from '../multichainSwapExecution';

const calculateGasReserve = vi.hoisted(() => vi.fn());

vi.mock('../chainKitClient', async importOriginal => ({
    ...(await importOriginal<typeof import('../chainKitClient')>()),
    getChainKitTransactionHelper: async () => ({ calculateGasReserve })
}));

vi.mock('../../../chains/chainkitLoader', () => ({
    loadChainkit: async () => undefined,
    chainkit: () => ({
        Asset: { Coin: { Companion: { of: () => ({}) } } },
        Account: { Companion: { watch: () => ({}) } },
        Fee: { Value: class {} },
        GasReservePolicy: { ShrinkToFit: 'shrink-to-fit', DrainOrError: 'drain-or-error' }
    })
}));

describe('isSwapFeeRepriced', () => {
    it('takes a fee up to half again above the confirmed one as drift', () => {
        expect(isSwapFeeRepriced(100n, 90n)).toBe(false);
        expect(isSwapFeeRepriced(100n, 150n)).toBe(false);
        expect(isSwapFeeRepriced(100n, 151n)).toBe(true);
        expect(isSwapFeeRepriced(0n, 1n)).toBe(true);
    });
});

describe('resolveSwapFee', () => {
    const ok = <T>(value: T) => ({ value, error: null, isOk: true, isErr: false });
    const err = (error: Error) => ({ value: null, error, isOk: false, isErr: true });
    const transaction = {} as Parameters<typeof resolveSwapFee>[1];
    const fee = { amount: 10n } as unknown as NonNullable<Parameters<typeof resolveSwapFee>[2]>;
    const mediator = (calculated: unknown, fallback: unknown) =>
        ({
            fee: {
                calculateFee: vi.fn().mockResolvedValue(calculated),
                getDefaultFee: vi.fn().mockResolvedValue(fallback)
            }
        } as unknown as Parameters<typeof resolveSwapFee>[0]);

    it('takes the fee the backend states as estimated', async () => {
        const m = mediator(err(new Error('unused')), err(new Error('unused')));
        await expect(resolveSwapFee(m, transaction, fee)).resolves.toEqual({
            fee,
            estimated: true
        });
    });

    it('falls back to the default fee as an unestimated one', async () => {
        await expect(
            resolveSwapFee(mediator(err(new Error('estimate')), ok(fee)), transaction)
        ).resolves.toEqual({ fee, estimated: false });
    });

    it('reports the estimate failure when the chain has no default fee', async () => {
        const shortage = new Error('insufficient inputs');
        await expect(
            resolveSwapFee(mediator(err(shortage), err(new Error('not implemented'))), transaction)
        ).rejects.toBe(shortage);
    });
});

describe('reserveMainGas', () => {
    type Args = Parameters<typeof reserveMainGas>;
    const reserve = (isMax: boolean, editable: boolean) =>
        reserveMainGas(
            {
                isMax,
                prepared: { operation: { payloads: [{ amount_editable: editable }] } }
            } as unknown as Args[0],
            { chain: {} } as unknown as Args[1],
            {
                payloads: [{ transaction: () => ({ transaction: { account: {}, amount: 50n } }) }]
            } as unknown as Args[2],
            { address: {} } as unknown as Args[3],
            1n
        );
    // As chain-kit: a balance of 100 is emptied for a MAX, or when a shrinkable amount overdraws.
    calculateGasReserve.mockImplementation(
        async (_account, _energy, amount: bigint, isMax: boolean) => ({
            value: isMax
                ? { amount: 99n, isAmountAdjusted: true, error: null }
                : { amount, isAmountAdjusted: false, error: null },
            error: null,
            isOk: true,
            isErr: false
        })
    );

    it('takes a MAX fill with an exact amount as covered when the balance holds it', async () => {
        await expect(reserve(true, false)).resolves.toEqual({
            trimmedAmount: undefined,
            insufficient: false
        });
        expect(calculateGasReserve.mock.lastCall?.[3]).toBe(false);
        expect(calculateGasReserve.mock.lastCall?.[5]).toBe('drain-or-error');
    });

    it('lets chain-kit move an editable MAX fill', async () => {
        await expect(reserve(true, true)).resolves.toEqual({
            trimmedAmount: 99n,
            insufficient: false
        });
        expect(calculateGasReserve.mock.lastCall?.[5]).toBe('shrink-to-fit');
    });

    it('never moves a typed amount', async () => {
        await expect(reserve(false, true)).resolves.toEqual({
            trimmedAmount: undefined,
            insufficient: false
        });
    });
});
