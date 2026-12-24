/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import { IStorage } from '../../../Storage';
import type { WalletConnectRequestPayload } from '../wcRequestTypes';
import { wcSignedTransactions } from '../wcSignedTransactions';

const memoryStorage = () => {
    const values = new Map<string, unknown>();
    return {
        get: async (key: string) => values.get(key) ?? null,
        set: async (key: string, value: unknown) => {
            values.set(key, value);
            return value;
        }
    } as unknown as IStorage;
};

const request = {
    topic: 'topic-1',
    id: 5,
    caipChain: 'eip155:1',
    network: 'eth',
    address: '0x01',
    kind: 'eth_sendTransaction',
    transaction: { from: '0x01', to: '0x02', value: '0x10' }
} as const;

const signed = { raw: '0x0102', hash: '0x03' };

describe('wcSignedTransactions', () => {
    it('gives the same request its signed bytes back', async () => {
        const journal = wcSignedTransactions(memoryStorage());
        await journal.set(request, signed);

        await expect(journal.get({ ...request })).resolves.toEqual(signed);
    });

    it('has nothing for another transaction with the same id', async () => {
        const journal = wcSignedTransactions(memoryStorage());
        await journal.set(request, signed);

        for (const transaction of [
            { ...request.transaction, to: '0x04' },
            { ...request.transaction, value: '0x1' },
            { ...request.transaction, data: '0xabcd' }
        ]) {
            await expect(journal.get({ ...request, transaction })).resolves.toBeUndefined();
        }
    });

    it('takes the numeric fields some dApps send', async () => {
        const numeric = {
            ...request,
            transaction: { ...request.transaction, gas: 21000, nonce: 5 }
        } as unknown as WalletConnectRequestPayload & { kind: 'eth_sendTransaction' };
        const journal = wcSignedTransactions(memoryStorage());

        await expect(journal.get(numeric)).resolves.toBeUndefined();
        await journal.set(numeric, signed);
        await expect(journal.get(numeric)).resolves.toEqual(signed);
    });
});
