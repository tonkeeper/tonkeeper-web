/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@ton-keychain/core', () => ({}));
vi.mock('@ton-keychain/trx', () => ({
    TronAddressUtils: { hexToBase58: (hex: string) => `T${hex.replace(/^0x/, '')}` }
}));
vi.mock('../chainkit/multichainApiAuth', async importOriginal => ({
    ...(await importOriginal<typeof import('../chainkit/multichainApiAuth')>()),
    reregisterMultichainWallet: vi.fn()
}));

import * as chains from '../../chains';
import { IAppSdk } from '../../AppSdk';
import { AccountMultichain } from '../../entries/account';
import { APIConfig } from '../../entries/apis';
import { WalletVersion, isSolWallet } from '../../entries/wallet';
import { AppKey } from '../../Keys';
import { IStorage } from '../../Storage';
import { accountsStorage } from '../accountsStorage';
import { reregisterMultichainWallet } from '../chainkit/multichainApiAuth';
import {
    createAccountMultichainByMnemonic,
    createMultichainAccountWithTonVersion
} from '../multichainCreateService';
import {
    addMissingMultichainNetworks,
    missingMultichainNetworks,
    multichainSeedsMissingNetworks
} from '../multichainNewNetworks';

beforeAll(() => chains.ensureReady());
afterEach(() => vi.mocked(reregisterMultichainWallet).mockReset());

class JsonStorage implements IStorage {
    private store = new Map<string, string>();

    get = async <R>(key: string): Promise<R | null> => {
        const raw = this.store.get(key);
        return raw === undefined ? null : (JSON.parse(raw) as R);
    };

    set = async <R>(key: string, value: R): Promise<R | null> => {
        this.store.set(key, JSON.stringify(value));
        return value;
    };

    setBatch = async <V extends Record<string, unknown>>(values: V): Promise<V> => {
        for (const [k, v] of Object.entries(values)) this.store.set(k, JSON.stringify(v));
        return values;
    };

    delete = async <R>(key: string): Promise<R | null> => {
        const current = await this.get<R>(key);
        this.store.delete(key);
        return current;
    };

    clear = async (): Promise<void> => this.store.clear();
}

const CANONICAL_BIP39 =
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(
        ' '
    );

const context = {
    mainnetApi: {} as APIConfig,
    testnetApi: {} as APIConfig,
    defaultWalletVersion: WalletVersion.V5R1
};

const auth = { kind: 'password', encryptedSecret: 'test-encrypted' } as const;

const PRE_NEW_NETWORK_ROWS = ['ton', 'ton', 'tron', 'eth', 'btc', 'base', 'bsc', 'arb'];

/** An account as created before the new networks: no Solana wallet, eight registered rows. */
const legacyAccount = async (storage: IStorage): Promise<AccountMultichain> => {
    const account = await createAccountMultichainByMnemonic(context, storage, CANONICAL_BIP39, {
        enabledChains: ['ton', 'evm', 'btc', 'tron'],
        auth,
        tonVersion: WalletVersion.V5R1
    });
    await storage.set(AppKey.MULTICHAIN_WALLET_REGISTRATION, {
        [account.multichainWalletId!]: {
            accounts: PRE_NEW_NETWORK_ROWS.map(chain => ({ chain, address: 'x' })),
            registered: true
        }
    });
    await accountsStorage(storage).setAccounts([account]);
    return account;
};

const sdkOf = (storage: IStorage) => ({ storage } as unknown as IAppSdk);

describe('missingMultichainNetworks', () => {
    it('lists every new network, in display order, for an account that predates them', async () => {
        const storage = new JsonStorage();
        const account = await legacyAccount(storage);
        expect(await missingMultichainNetworks(storage, account)).toEqual([
            'sol',
            'robinhood',
            'polygon',
            'avax'
        ]);
    });

    it('lists nothing for an account created with every network', async () => {
        const storage = new JsonStorage();
        const account = await createAccountMultichainByMnemonic(context, storage, CANONICAL_BIP39, {
            enabledChains: ['ton', 'evm', 'btc', 'tron', 'sol'],
            auth,
            tonVersion: WalletVersion.V5R1
        });
        expect(await missingMultichainNetworks(storage, account)).toEqual([]);
    });

    it('lists Solana when its row is registered but the account holds no wallet for it', async () => {
        const storage = new JsonStorage();
        const account = await createAccountMultichainByMnemonic(context, storage, CANONICAL_BIP39, {
            enabledChains: ['ton', 'evm'],
            auth,
            tonVersion: WalletVersion.V5R1
        });
        expect(await missingMultichainNetworks(storage, account)).toEqual(['sol']);
    });

    it('groups the TON-version accounts of one seed and unions what they lack', async () => {
        const storage = new JsonStorage();
        const account = await legacyAccount(storage);
        const twin = await createMultichainAccountWithTonVersion(
            context,
            storage,
            CANONICAL_BIP39,
            account,
            WalletVersion.V4R2
        );
        const groups = await multichainSeedsMissingNetworks(storage, [account, twin]);
        expect(groups).toHaveLength(1);
        expect(groups[0].accounts.map(a => a.id)).toEqual([account.id, twin.id]);
        expect(groups[0].missing).toEqual(['sol', 'robinhood', 'polygon', 'avax']);
    });
});

describe('addMissingMultichainNetworks', () => {
    it('registers every row, then gives each account of the seed a Solana wallet', async () => {
        const storage = new JsonStorage();
        const account = await legacyAccount(storage);
        const [group] = await multichainSeedsMissingNetworks(storage, [account]);

        const [updated] = await addMissingMultichainNetworks(
            sdkOf(storage),
            group,
            CANONICAL_BIP39
        );

        const registeredChains = vi
            .mocked(reregisterMultichainWallet)
            .mock.calls[0][2].map(row => row.chain);
        expect(registeredChains).toEqual(
            expect.arrayContaining(['sol', 'polygon', 'avax', 'robinhood', 'eth', 'ton'])
        );
        const solWallet = updated.wallets.find(isSolWallet)!;
        expect(updated.activeWalletByChain.sol).toBe(solWallet.id);
        expect(updated.enabledChains).toContain('sol');

        const [stored] = await accountsStorage(storage).getAccounts();
        expect((stored as AccountMultichain).getWalletByChain('sol')?.id).toBe(solWallet.id);
    });

    it('leaves the accounts untouched when the backend refuses the registration', async () => {
        const storage = new JsonStorage();
        const account = await legacyAccount(storage);
        const [group] = await multichainSeedsMissingNetworks(storage, [account]);
        vi.mocked(reregisterMultichainWallet).mockRejectedValue(new Error('register failed'));

        await expect(
            addMissingMultichainNetworks(sdkOf(storage), group, CANONICAL_BIP39)
        ).rejects.toThrow('register failed');

        const [stored] = await accountsStorage(storage).getAccounts();
        expect((stored as AccountMultichain).getWalletByChain('sol')).toBeUndefined();
    });
});
