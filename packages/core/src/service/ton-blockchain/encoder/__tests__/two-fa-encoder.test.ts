/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Address, beginCell } from '@ton/core';
import { AccountsApi, BlockchainApi } from '../../../../tonApiV2';
import {
    classifyTwoFASecurity,
    TwoFAEncoder,
    TwoFAForeignPluginKeysError
} from '../two-fa-encoder';

const WALLET = Address.parse('0:' + '11'.repeat(32));
const OTHER = Address.parse('0:' + '22'.repeat(32));
const SERVICE_KEY = 123n;
const SEED_KEY = 456n;

const addrStack = (address: Address) => ({
    type: 'cell',
    cell: beginCell().storeAddress(address).endCell().toBoc().toString('hex')
});
const numStack = (n: bigint) => ({ type: 'num', num: '0x' + n.toString(16) });

const mockPlugin = (params: {
    status?: string;
    walletAddr?: Address;
    root?: bigint;
    seed?: bigint;
    seqno?: bigint;
    failOn?: string;
}) => {
    vi.spyOn(AccountsApi.prototype, 'getAccount').mockResolvedValue({
        status: params.status ?? 'active'
    } as never);
    vi.spyOn(BlockchainApi.prototype, 'execGetMethodForBlockchainAccount').mockImplementation(
        (async ({ methodName }: { methodName: string }) => {
            if (methodName === params.failOn) {
                return { success: false, stack: [] };
            }
            const stack =
                methodName === 'get_wallet_addr'
                    ? [addrStack(params.walletAddr ?? WALLET)]
                    : methodName === 'get_root_pubkey'
                    ? [numStack(params.root ?? SERVICE_KEY)]
                    : methodName === 'get_seed_pubkey'
                    ? [numStack(params.seed ?? SEED_KEY)]
                    : methodName === 'get_seqno'
                    ? [numStack(params.seqno ?? 1n)]
                    : [{ type: 'null' }];
            return { success: true, stack };
        }) as never
    );
};

const encoder = () => new TwoFAEncoder({ tonApiV2: {} } as never, WALLET.toRawString());
const expected = { servicePubKey: SERVICE_KEY, seedPubKey: SEED_KEY };

afterEach(() => vi.restoreAllMocks());

describe('TwoFAEncoder.checkPluginKeys', () => {
    it('reports not_deployed for an inactive plugin account', async () => {
        mockPlugin({ status: 'uninit' });
        expect(await encoder().checkPluginKeys(expected)).toBe('not_deployed');
    });

    it('reports genuine when all three values match', async () => {
        mockPlugin({});
        expect(await encoder().checkPluginKeys(expected)).toBe('genuine');
    });

    it.each([
        ['wallet address', { walletAddr: OTHER }],
        ['service key', { root: 1n }],
        ['wallet key', { seed: 1n }]
    ])('reports foreign when the %s differs', async (_, override) => {
        mockPlugin(override);
        expect(await encoder().checkPluginKeys(expected)).toBe('foreign');
    });

    it('reports uninstalled for zero keys at seqno 0', async () => {
        mockPlugin({ root: 0n, seed: 0n, seqno: 0n });
        expect(await encoder().checkPluginKeys(expected)).toBe('uninstalled');
    });

    it('reports foreign for zero keys at seqno above 0', async () => {
        mockPlugin({ root: 0n, seed: 0n, seqno: 3n });
        expect(await encoder().checkPluginKeys(expected)).toBe('foreign');
    });

    it('fails closed when a getter fails', async () => {
        mockPlugin({ failOn: 'get_root_pubkey' });
        await expect(encoder().checkPluginKeys(expected)).rejects.toThrow();
    });
});

describe('TwoFAEncoder.encodeInstall', () => {
    it('refuses to build actions for a plugin with foreign keys', async () => {
        mockPlugin({ root: 1n });
        await expect(encoder().encodeInstall(expected)).rejects.toBeInstanceOf(
            TwoFAForeignPluginKeysError
        );
    });
});

describe('TwoFAEncoder.encodeInstall for an uninstalled plugin', () => {
    it('builds the install actions', async () => {
        mockPlugin({ root: 0n, seed: 0n, seqno: 0n });
        const e = encoder();
        vi.spyOn(e, 'isPluginAddedToWalletExtensionsList').mockResolvedValue(false);
        const actions = await e.encodeInstall(expected);
        expect(actions.map(a => a.type)).toEqual(['sendMsg', 'addExtension']);
    });
});

describe('classifyTwoFASecurity', () => {
    const c = classifyTwoFASecurity;

    it('maps the five compromised cases', () => {
        expect(c({ keys: 'foreign', inWalletExtensions: false, signatureAllowed: true })).toBe(
            'unavailable'
        );
        expect(c({ keys: 'foreign', inWalletExtensions: true, signatureAllowed: true })).toBe(
            'foreign_removable'
        );
        expect(c({ keys: 'foreign', inWalletExtensions: true, signatureAllowed: false })).toBe(
            'foreign_compromised'
        );
        expect(c({ keys: 'not_deployed', inWalletExtensions: true, signatureAllowed: false })).toBe(
            'orphan_blocked'
        );
        expect(c({ keys: 'not_deployed', inWalletExtensions: true, signatureAllowed: true })).toBe(
            'orphan_removable'
        );
    });

    it('treats an uninstalled plugin in the extensions list as an orphan', () => {
        expect(c({ keys: 'uninstalled', inWalletExtensions: true, signatureAllowed: true })).toBe(
            'orphan_removable'
        );
        expect(c({ keys: 'uninstalled', inWalletExtensions: true, signatureAllowed: false })).toBe(
            'orphan_blocked'
        );
    });

    it('stays ok for clean and genuine wallets', () => {
        expect(c({ keys: 'not_deployed', inWalletExtensions: false, signatureAllowed: true })).toBe(
            'ok'
        );
        expect(c({ keys: 'genuine', inWalletExtensions: true, signatureAllowed: true })).toBe('ok');
        expect(c({ keys: 'uninstalled', inWalletExtensions: false, signatureAllowed: true })).toBe(
            'ok'
        );
    });
});

describe('getPluginSeqno', () => {
    const rejectWith = (error: unknown) =>
        vi
            .spyOn(BlockchainApi.prototype, 'execGetMethodForBlockchainAccount')
            .mockRejectedValue(error);

    it('rethrows a 429', async () => {
        rejectWith(Object.assign(new Error('limit'), { response: { status: 429 } }));
        await expect(encoder().getPluginSeqno()).rejects.toThrow('limit');
    });

    it('rethrows a network error', async () => {
        rejectWith(Object.assign(new Error('offline'), { name: 'FetchError' }));
        await expect(encoder().getPluginSeqno()).rejects.toThrow('offline');
    });

    it('reads a missing contract as seqno 0', async () => {
        rejectWith(Object.assign(new Error('not found'), { response: { status: 404 } }));
        expect(await encoder().getPluginSeqno()).toBe(0);
    });
});
