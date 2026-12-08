/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getAccounts = vi.fn();

vi.mock('../../tonApiV2', () => ({
    AccountsApi: class {
        getAccounts = getAccounts;
    }
}));

import { APIConfig } from '../../entries/apis';
import { BatchedAccountsFetcher, fetchAccountBatched } from '../ton-blockchain/api-utils';

const ADDRESS_A = 'UQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJKZ';
const ADDRESS_B = 'EQBGhqLAZseEqRXz4ByFPTGV7SVMlI4hrbs-Sps_Xzx01x8G';
const RAW_A = '0:0000000000000000000000000000000000000000000000000000000000000000';
const RAW_B = '0:4686a2c066c784a915f3e01c853d3195ed254c948e21adbb3e4a9b3f5f3c74d7';

const api = { tonApiV2: {} } as unknown as APIConfig;

describe('fetchAccountBatched', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        getAccounts.mockReset();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('rejects every waiting caller when the request fails', async () => {
        const failure = new Error('aborted');
        getAccounts.mockRejectedValue(failure);

        const first = fetchAccountBatched(api, ADDRESS_A);
        const second = fetchAccountBatched(api, ADDRESS_B);
        const assertions = Promise.all([
            expect(first).rejects.toBe(failure),
            expect(second).rejects.toBe(failure)
        ]);

        await vi.advanceTimersByTimeAsync(100);
        await assertions;
        expect(getAccounts).toHaveBeenCalledTimes(1);
    });

    it('rejects a caller whose address is missing in the response and resolves the others', async () => {
        getAccounts.mockResolvedValue({ accounts: [{ address: RAW_B, status: 'active' }] });

        const missing = fetchAccountBatched(api, ADDRESS_A);
        const present = fetchAccountBatched(api, ADDRESS_B);
        const assertions = Promise.all([
            expect(missing).rejects.toThrow('missing in response'),
            expect(present).resolves.toEqual({ address: RAW_B, status: 'active' })
        ]);

        await vi.advanceTimersByTimeAsync(100);
        await assertions;
    });

    it('starts a new batch after a failed one', async () => {
        getAccounts.mockRejectedValueOnce(new Error('aborted'));
        getAccounts.mockResolvedValueOnce({ accounts: [{ address: RAW_A, status: 'uninit' }] });

        const failed = fetchAccountBatched(api, ADDRESS_A);
        const failedAssertion = expect(failed).rejects.toThrow('aborted');
        await vi.advanceTimersByTimeAsync(100);
        await failedAssertion;

        const next = fetchAccountBatched(api, ADDRESS_A);
        const nextAssertion = expect(next).resolves.toEqual({ address: RAW_A, status: 'uninit' });
        await vi.advanceTimersByTimeAsync(100);
        await nextAssertion;
    });
});

describe('BatchedAccountsFetcher', () => {
    it('rejects a caller when the response has no accounts', async () => {
        getAccounts.mockResolvedValue({ accounts: [] });
        const fetcher = new BatchedAccountsFetcher(api);
        const reject = vi.fn();
        const resolve = vi.fn();
        fetcher.addAccount(ADDRESS_A, { resolve, reject });

        await vi.waitFor(() => expect(reject).toHaveBeenCalledTimes(1));
        expect(resolve).not.toHaveBeenCalled();
    });
});
