/* eslint-disable import/no-extraneous-dependencies */
import { beginCell } from '@ton/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { APIConfig } from '../../../entries/apis';
import { BlockchainApi } from '../../../tonApiV2';
import { confirmTonBroadcast } from '../confirmTonBroadcast';

const api = { tonApiV2: {} } as APIConfig;
const message = beginCell().storeUint(1, 32).endCell();

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('confirmTonBroadcast', () => {
    it('repeats the same message until the lookup finds it', async () => {
        vi.useFakeTimers();
        let lookups = 0;
        vi.spyOn(
            BlockchainApi.prototype,
            'getBlockchainTransactionByMessageHash'
        ).mockImplementation(async () => {
            if (++lookups < 8) throw new Error('not found');
            return {} as never;
        });
        const send = vi
            .spyOn(BlockchainApi.prototype, 'sendBlockchainMessage')
            .mockRejectedValue(new Error('offline'));

        const result = confirmTonBroadcast(api, message);
        await vi.advanceTimersByTimeAsync(60_000);

        await expect(result).resolves.toBe(true);
        expect(send).toHaveBeenCalledWith({
            sendBlockchainMessageRequest: { boc: message.toBoc().toString('base64') }
        });
    });

    it('leaves the outcome unknown when stopped', async () => {
        const controller = new AbortController();
        controller.abort();

        await expect(
            confirmTonBroadcast(api, message, { signal: controller.signal })
        ).resolves.toBe(false);
    });
});
