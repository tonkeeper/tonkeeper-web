/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginCell, Cell } from '@ton/core';
import BigNumber from 'bignumber.js';
import { Configuration } from '../../../../batteryApi';
import { APIConfig } from '../../../../entries/apis';
import { CellSigner } from '../../../../entries/signer';
import { TonWalletStandard, WalletVersion } from '../../../../entries/wallet';
import { NotEnoughBatteryBalanceError } from '../../../../errors/NotEnoughBatteryBalanceError';
import { BatteryMessageSender } from '../battery-message-sender';
import { BatteryTransportMessageSender } from '../battery-transport-message-sender';
import { WalletMessageSender } from '../wallet-message-sender';
import { sentMessageHash } from '../sent-message-hash';

const wallet = {
    id: '0:' + '0'.repeat(64),
    rawAddress: '0:' + '0'.repeat(64),
    publicKey: '0'.repeat(64),
    version: WalletVersion.V5R1
} as TonWalletStandard;

let nextExternal = 0;
const freshExternal = () =>
    beginCell().storeUint(0xbadc0de, 32).storeUint(nextExternal++, 32).endCell();

const relayerHash = 'ab'.repeat(32);

const batterySender = (fetchApi: typeof fetch, external: Cell) => {
    const sender = new BatteryMessageSender(
        {
            messageTtl: 300,
            excessAddress: '0:' + '1'.repeat(64),
            authToken: 'proof-token',
            // One charge costs 0.0025 TON.
            batteryUnitTonRate: new BigNumber('0.0025')
        },
        {
            tonApi: {} as APIConfig,
            batteryApi: new Configuration({ basePath: 'https://battery.test', fetchApi })
        },
        wallet,
        {} as CellSigner
    );
    vi.spyOn(
        sender as unknown as { toExternal: () => Promise<Cell> },
        'toExternal'
    ).mockResolvedValue(external);
    return sender;
};

const emulateResponse = (headers: Record<string, string>, extraNano = -10_000_000) =>
    new Response(JSON.stringify({ event: { actions: [], extra: extraNano } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...headers }
    });

describe('BatteryMessageSender.estimate', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('prices the fee in charges and turns Excess into refunded charges', async () => {
        const fetchApi = vi.fn(async () =>
            emulateResponse({
                'Allowed-By-Battery': 'true',
                'Supported-By-Battery': 'true',
                Excess: '4000000'
            })
        );

        const estimation = await batterySender(fetchApi, freshExternal()).estimate({
            messages: [],
            sendMode: 3
        });

        // 0.01 TON / 0.0025 = 4 charges; 0.004 TON excess / 0.0025 = 1.6, rounded up to 2.
        expect(estimation.fee).toEqual({ type: 'battery', charges: 4, excessCharges: 2 });
    });

    it.each(['0', '-5', 'abc', '1e400', '10000000001'])(
        'leaves excessCharges out when Excess is %s',
        async excess => {
            const fetchApi = vi.fn(async () =>
                emulateResponse({ 'Allowed-By-Battery': 'true', Excess: excess })
            );

            const estimation = await batterySender(fetchApi, freshExternal()).estimate({
                messages: [],
                sendMode: 3
            });

            expect(estimation.fee).toEqual({ type: 'battery', charges: 4 });
        }
    );

    it.each([
        ['Allowed-By-Battery', 'false'],
        ['Supported-By-Battery', 'false'],
        ['Supported-By-Battery', 'FALSE']
    ])('turns Battery off when %s is %s', async (header, value) => {
        const fetchApi = vi.fn(async () => emulateResponse({ [header]: value }));

        await expect(
            batterySender(fetchApi, freshExternal()).estimate({ messages: [], sendMode: 3 })
        ).rejects.toBeInstanceOf(NotEnoughBatteryBalanceError);
    });
});

describe('sentMessageHash', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('returns the relayer hash for a Battery send, also for a cell rebuilt from its BOC', async () => {
        const external = freshExternal();
        const fetchApi = vi.fn(
            async () =>
                new Response(null, {
                    status: 200,
                    headers: { 'X-Battery-Relayer-Message-Hash': relayerHash.toUpperCase() }
                })
        );

        await batterySender(fetchApi, external).send({ messages: [], sendMode: 3 });

        expect(sentMessageHash(external)).toBe(relayerHash);
        expect(sentMessageHash(Cell.fromBase64(external.toBoc().toString('base64')))).toBe(
            relayerHash
        );
    });

    it.each([
        ['absent', undefined],
        ['not a 32-byte hex hash', 'not-a-hash']
    ])('falls back to the own hash when the header is %s', async (_, value) => {
        const external = freshExternal();
        const fetchApi = vi.fn(
            async () =>
                new Response(null, {
                    status: 200,
                    headers: value ? { 'X-Battery-Relayer-Message-Hash': value } : {}
                })
        );

        await batterySender(fetchApi, external).send({ messages: [], sendMode: 3 });

        expect(sentMessageHash(external)).toBe(external.hash().toString('hex'));
    });

    it('reads the relayer hash on the battery transport send too', async () => {
        const external = freshExternal();
        vi.spyOn(WalletMessageSender.prototype, 'toExternal').mockResolvedValue(external);
        const fetchApi = vi.fn(
            async () =>
                new Response(null, {
                    status: 200,
                    headers: { 'X-Battery-Relayer-Message-Hash': `0x${relayerHash}` }
                })
        );
        const sender = new BatteryTransportMessageSender(
            {} as APIConfig,
            wallet,
            {} as CellSigner,
            {
                api: new Configuration({ basePath: 'https://battery.test', fetchApi }),
                authToken: 'proof-token'
            }
        );

        await sender.send({ messages: [], sendMode: 3 });

        expect(sentMessageHash(external)).toBe(relayerHash);
    });
});
