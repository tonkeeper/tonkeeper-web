/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAccount = vi.fn();

vi.mock('../../../tonApiV2', async importOriginal => ({
    ...(await importOriginal<Record<string, unknown>>()),
    AccountsApi: vi.fn().mockImplementation(() => ({ getAccount }))
}));

import { userInputAddressIsBounceable } from '../utils';

const ADDRESS = '0:0000000000000000000000000000000000000000000000000000000000000000';

describe('userInputAddressIsBounceable', () => {
    beforeEach(() => {
        getAccount.mockReset();
    });

    it('rejects at once on a 429 without retrying', async () => {
        const error = { response: { status: 429 } };
        getAccount.mockRejectedValue(error);
        await expect(userInputAddressIsBounceable({ tonApiV2: {} } as never, ADDRESS)).rejects.toBe(
            error
        );
        expect(getAccount).toHaveBeenCalledTimes(1);
    });
});
