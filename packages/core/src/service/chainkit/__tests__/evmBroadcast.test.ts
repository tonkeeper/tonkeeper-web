/* eslint-disable import/no-extraneous-dependencies */
import type { Account, ChainMediator } from '@tonkeeper/chainkit';
import { keccak256 } from 'ethers';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { chainkit, loadChainkit } from '../../../chains/chainkitLoader';
import { isBroadcastOutcomeUnknown } from '../../../utils/broadcastOutcome';
import {
    broadcastEvmTransaction,
    EvmNonceTakenError,
    isEvmBroadcastRefusal,
    signedEvmTransaction
} from '../evmBroadcast';

beforeAll(() => loadChainkit());
afterEach(() => vi.useRealTimers());

const transaction = { raw: '0x0102', hash: keccak256('0x0102') };

const lost = () => ({
    isOk: false,
    error: new (chainkit().NodeError.NetworkWrap)(new Error('timeout'))
});
const rejected = (message: string) => ({
    isOk: false,
    error: new (chainkit().NodeError.Rejected)(-32000, message)
});
const found = () => ({ isOk: true, value: {} });
const missing = () => ({
    isOk: false,
    error: new (chainkit().TxError.NotFound)(transaction.hash)
});

const run = (
    sendRawTransaction: () => unknown,
    findTransaction: () => unknown,
    options: { onChecking?: () => void; signal?: AbortSignal } = {}
) => {
    const node = {
        sendRawTransaction: vi.fn(async () => sendRawTransaction()),
        findTransaction: vi.fn(async () => findTransaction())
    };
    const result = broadcastEvmTransaction({
        mediator: { transaction: node } as unknown as ChainMediator,
        account: {} as Account,
        transaction,
        ...options
    });
    return { node, result };
};

describe('signedEvmTransaction', () => {
    it('reads the encoded bytes of the signing output', () => {
        const output = Int8Array.from([0x0a, 2, 1, 2, 0x12, 1, 9]);
        expect(signedEvmTransaction(output)).toEqual(transaction);
    });
});

describe('broadcastEvmTransaction', () => {
    it('takes "already known" as sent', async () => {
        const { result } = run(() => rejected('already known'), missing);
        await expect(result).resolves.toBe(transaction.hash);
    });

    it('looks a lost broadcast up by hash and repeats only the same bytes', async () => {
        vi.useFakeTimers();
        const onChecking = vi.fn();
        let lookups = 0;
        const { node, result } = run(lost, () => (++lookups > 7 ? found() : missing()), {
            onChecking
        });
        await vi.advanceTimersByTimeAsync(60_000);
        await expect(result).resolves.toBe(transaction.hash);
        expect(onChecking).toHaveBeenCalledTimes(1);
        expect(node.sendRawTransaction.mock.calls.length).toBeGreaterThan(1);
        for (const call of node.sendRawTransaction.mock.calls as unknown[][]) {
            expect(call[1]).toBe(transaction.raw);
        }
    });

    it('refuses a used nonce the network does not have the transaction for', async () => {
        vi.useFakeTimers();
        const { node, result } = run(() => rejected('nonce too low'), missing);
        const failure = result.catch(e => e);
        await vi.advanceTimersByTimeAsync(60_000);
        const error = await failure;
        expect(error).toBeInstanceOf(EvmNonceTakenError);
        expect(isEvmBroadcastRefusal(error)).toBe(true);
        expect(node.sendRawTransaction).toHaveBeenCalledTimes(1);
    });

    it('throws a definite refusal without checking', async () => {
        const onChecking = vi.fn();
        const { result } = run(() => rejected('intrinsic gas too low'), missing, { onChecking });
        const error = await result.catch(e => e);
        expect(isEvmBroadcastRefusal(error)).toBe(true);
        expect(onChecking).not.toHaveBeenCalled();
    });

    it('stops with an unknown outcome when aborted', async () => {
        const controller = new AbortController();
        const { result } = run(lost, missing, {
            signal: controller.signal,
            onChecking: () => controller.abort()
        });
        const error = await result.catch(e => e);
        expect(isBroadcastOutcomeUnknown(error)).toBe(true);
        expect(isEvmBroadcastRefusal(error)).toBe(false);
    });
});
