/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import { resolveSwapFee } from '../multichainSwapExecution';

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
