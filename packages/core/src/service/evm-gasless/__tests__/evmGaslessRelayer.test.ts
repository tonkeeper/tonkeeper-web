/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { EvmGaslessError, EvmGaslessRelayer, estimatesOf } from '../evmGaslessRelayer';

const errorResponse = (code: string, message: string) => ({
    response: new Response(JSON.stringify({ error: { code, message } }), { status: 400 })
});

const relayerWith = (gaslessSend: unknown) => {
    const relayer = new EvmGaslessRelayer({} as never);
    (relayer as unknown as { api: unknown }).api = { gaslessSend };
    return relayer;
};

const operation = { id: 'op', payloads: [] };

describe('evm gasless relayer', () => {
    it('reads value fees and flags the battery', () => {
        const estimates = estimatesOf([
            {
                asset: { id: 'battery/mainnet', name: 'Battery', symbol: 'B', decimals: 0 },
                available: true,
                fee: { type: 'value', assetId: 'battery/mainnet', data: { amount: '4' } }
            },
            {
                asset: { id: 'x', name: 'X', symbol: 'X', decimals: 6 },
                available: false,
                fee: { type: 'gas', assetId: 'x', data: {} }
            }
        ] as never);
        expect(estimates).toHaveLength(1);
        expect(estimates[0]).toMatchObject({ isBattery: true, fee: 4n });
    });

    it('keeps the relayer reason of a refusal', async () => {
        const send = vi
            .fn()
            .mockRejectedValue(errorResponse('insufficient_funds', 'Not enough USDT'));
        const error = await relayerWith(send)
            .send(operation)
            .catch(e => e);
        expect(error).toBeInstanceOf(EvmGaslessError);
        expect(error).toMatchObject({
            kind: 'rejected',
            reason: 'Not enough USDT',
            code: 'insufficient_funds',
            mayHaveBroadcast: false
        });
    });

    it('treats already_sent as final', async () => {
        const send = vi.fn().mockRejectedValue(errorResponse('already_sent', 'Sent before'));
        const error = await relayerWith(send)
            .send(operation)
            .catch(e => e);
        expect(error).toMatchObject({ kind: 'final', mayHaveBroadcast: true });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('treats an unknown status as final and sends once', async () => {
        const send = vi.fn().mockResolvedValue({ operationId: 'op', status: 'unknown' });
        const error = await relayerWith(send)
            .send(operation)
            .catch(e => e);
        expect(error).toMatchObject({ kind: 'final', mayHaveBroadcast: true });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('returns the hash of an ok send', async () => {
        const send = vi
            .fn()
            .mockResolvedValue({ operationId: 'op', status: 'ok', txHash: '0xabc' });
        expect(await relayerWith(send).send(operation)).toBe('0xabc');
    });

    it('marks an expired emulation', async () => {
        const send = vi.fn().mockRejectedValue(errorResponse('emulation_expired', 'Gone'));
        const error = await relayerWith(send)
            .send(operation)
            .catch(e => e);
        expect(error.kind).toBe('expired');
    });
});
