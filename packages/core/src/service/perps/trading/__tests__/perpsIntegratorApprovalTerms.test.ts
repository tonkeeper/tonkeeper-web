/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { Integrator } from '../../../../perpsApiGenerated';
import type { IStorage } from '../../../../Storage';
import { PerpsIntegratorApprovalStore } from '../perpsIntegratorApprovals';
import type { PerpsServerClock } from '../perpsServerClock';

const YEAR_MS = 365 * 86_400_000;
const session = { accountIndex: 1n, apiKeyIndex: 3 };
const seed = ['one', 'two'];

const served: Integrator = {
    integratorAccountIndex: 7,
    integratorTakerFee: 900,
    integratorMakerFee: 900,
    maxPerpsTakerFee: 1000,
    maxPerpsMakerFee: 1000,
    maxSpotTakerFee: 0,
    maxSpotMakerFee: 0,
    approvalTtlMs: YEAR_MS
};

const prepare = (overrides: Partial<Integrator>) =>
    new PerpsIntegratorApprovalStore({
        walletId: 'wallet',
        storage: { get: async () => null, delete: async () => null } as unknown as IStorage,
        serverClock: {} as PerpsServerClock,
        readIntegrator: async () => ({ ...served, ...overrides }),
        tradingKeyHex: async () => undefined,
        mnemonic: async () => seed
    }).prepare(session, false, seed);

describe('PerpsIntegratorApprovalStore.prepare', () => {
    it('accepts the served schedule', async () => {
        await expect(prepare({})).resolves.toMatchObject({ mnemonic: seed });
    });

    it('accepts terms at the limits', async () => {
        await expect(
            prepare({
                maxPerpsTakerFee: 5000,
                maxPerpsMakerFee: 5000,
                approvalTtlMs: 2 * YEAR_MS
            })
        ).resolves.toBeDefined();
    });

    it.each<[string, Partial<Integrator>]>([
        ['a taker fee over the limit', { maxPerpsTakerFee: 5001 }],
        ['a maker fee over the limit', { maxPerpsMakerFee: 5001 }],
        ['a negative fee', { maxPerpsTakerFee: -1 }],
        ['a spot taker fee', { maxSpotTakerFee: 1 }],
        ['a spot maker fee', { maxSpotMakerFee: 1 }],
        ['no lifetime', { approvalTtlMs: 0 }],
        ['a lifetime over the limit', { approvalTtlMs: 2 * YEAR_MS + 1 }]
    ])('refuses %s', async (_, overrides) => {
        await expect(prepare(overrides)).rejects.toMatchObject({ kind: 'validation' });
    });

    it('needs no approval while attribution is off', async () => {
        await expect(
            prepare({ integratorAccountIndex: 0, approvalTtlMs: 0 })
        ).resolves.toBeUndefined();
    });
});
