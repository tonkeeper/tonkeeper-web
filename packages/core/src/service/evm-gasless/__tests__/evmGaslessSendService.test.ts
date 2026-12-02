/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { signRelayedOperation } = vi.hoisted(() => ({ signRelayedOperation: vi.fn() }));
vi.mock('../evmGaslessSigning', () => ({ signRelayedOperation }));

import { EvmGaslessError, EvmGaslessRelayer } from '../evmGaslessRelayer';
import { sendRelayedCalls, toleratedFee } from '../evmGaslessSendService';
import type { EvmGaslessCall } from '../evmGaslessCall';

const call = {
    kind: 'transfer',
    chainId: 'bsc/mainnet',
    sender: '0x9858effd232b4033e47d90003d41ec34ecaeda94',
    to: '0x9858effd232b4033e47d90003d41ec34ecaeda94',
    value: 0n,
    data: '0x'
} as unknown as EvmGaslessCall;

const relayerEmulating = (fee: bigint) => {
    const send = vi.fn().mockResolvedValue('0xhash');
    const relayer = {
        emulate: vi.fn().mockResolvedValue({
            assetId: 'asset',
            fee,
            expiresAt: new Date(Date.now() + 600_000),
            operation: { id: 'op', payloads: [] }
        }),
        send
    } as unknown as EvmGaslessRelayer;
    return { relayer, send };
};

const send = (relayer: EvmGaslessRelayer, feeKind: 'battery' | 'token', confirmedFee: bigint) =>
    sendRelayedCalls({
        relayer,
        calls: [call],
        assetId: 'asset',
        feeKind,
        confirmedFee,
        network: 'bsc' as never,
        mnemonic: []
    });

describe('sendRelayedCalls fee re-quote', () => {
    beforeEach(() => {
        signRelayedOperation.mockReset();
        signRelayedOperation.mockResolvedValue({ id: 'op', payloads: [] });
    });

    it('tolerates a token fee up to 5% above the confirmed one', () => {
        expect(toleratedFee(1_000_000n, 'token')).toBe(1_050_000n);
        expect(toleratedFee(3n, 'battery')).toBe(3n);
    });

    it('signs a token fee that drifted within the tolerance, bounded by the emulated fee', async () => {
        const { relayer, send: relayed } = relayerEmulating(2_512_297_508_103_683n);
        await expect(send(relayer, 'token', 2_511_881_930_435_794n)).resolves.toEqual({
            hash: '0xhash'
        });
        expect(signRelayedOperation).toHaveBeenCalledWith(
            expect.objectContaining({ confirmedFee: 2_512_297_508_103_683n })
        );
        expect(relayed).toHaveBeenCalledTimes(1);
    });

    it('refuses a token fee past the tolerance as repriced, without signing', async () => {
        const { relayer, send: relayed } = relayerEmulating(1_050_001n);
        const error = await send(relayer, 'token', 1_000_000n).catch(e => e);
        expect(error).toBeInstanceOf(EvmGaslessError);
        expect(error).toMatchObject({ kind: 'repriced', fee: 1_050_001n });
        expect(signRelayedOperation).not.toHaveBeenCalled();
        expect(relayed).not.toHaveBeenCalled();
    });

    it('holds Battery charges strictly', async () => {
        const { relayer } = relayerEmulating(2n);
        const error = await send(relayer, 'battery', 1n).catch(e => e);
        expect(error).toMatchObject({ kind: 'repriced' });
        expect(signRelayedOperation).not.toHaveBeenCalled();
    });
});
