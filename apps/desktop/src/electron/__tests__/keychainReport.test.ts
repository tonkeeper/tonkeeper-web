import { beforeEach, describe, expect, it, vi } from 'vitest';

const stores = vi.hoisted(() => new Map<string, Map<string, unknown>>());

vi.mock('electron', () => ({
    systemPreferences: { promptTouchID: vi.fn() }
}));

vi.mock('electron-store', () => ({
    default: class {
        private data: Map<string, unknown>;

        constructor(options?: { name?: string }) {
            const name = options?.name ?? 'config';
            const data = stores.get(name) ?? new Map<string, unknown>();
            stores.set(name, data);
            this.data = data;
        }

        get store() {
            return Object.fromEntries(this.data);
        }

        has(key: string) {
            return this.data.has(key);
        }

        get(key: string, fallback: unknown) {
            return this.data.has(key) ? this.data.get(key) : fallback;
        }

        set(key: string, value: unknown) {
            this.data.set(key, value);
        }

        delete(key: string) {
            this.data.delete(key);
        }

        clear() {
            this.data.clear();
        }
    }
}));

vi.mock('../biometryKeyStore', () => {
    class BiometryKeyInvalidatedError extends Error {}
    return {
        BiometryKeyInvalidatedError,
        biometryKeyStore: {
            isAvailable: () => false,
            seal: async (key: string) => `bio:${key}`,
            canOpen: () => true,
            open: async (sealed: string) => sealed.slice('bio:'.length)
        }
    };
});

// Every seal and open derives a key with a deliberately slow function.
vi.setConfig({ testTimeout: 30_000 });

const loadModules = async () => {
    vi.resetModules();
    const { keychainSettings } = await import('../keychainSettings');
    return { keychainSettings };
};

const PHRASE =
    'abandon ability able about above absent absorb abstract absurd abuse access accident';
const PASSWORD = 'Correct-horse-42';
const SETTINGS = { operation: 'settings' } as const;

const keychainEntries = (initial: Record<string, string> = {}) => {
    const values = new Map(Object.entries(initial));
    const entries = {
        values,
        keyCopy: null as string | null,
        unreadable: 0,
        list: async () => ({
            entries: [...values].map(([account, value]) => ({ account, value })),
            unreadable: entries.unreadable
        }),
        read: async (account: string) => values.get(account) ?? null,
        remove: async (account: string) => {
            values.delete(account);
        },
        write: async (account: string, value: string) => {
            values.set(account, value);
        },
        readKeyCopy: async () => entries.keyCopy,
        writeKeyCopy: async (sealedKey: string | null) => {
            entries.keyCopy = sealedKey;
        }
    };
    return entries;
};

describe('keychain reports', () => {
    beforeEach(() => {
        stores.clear();
    });

    it('reports a pass that sealed stored secrets as done, once', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE, 'Wallet-b': PHRASE });

        await keychainSettings.setPassword(PASSWORD, entries);

        expect(keychainSettings.takeReports()).toEqual([{ outcome: 'done' }]);
        expect(keychainSettings.takeReports()).toEqual([]);
    });

    it('reports nothing for a first password with no stored secrets', async () => {
        const { keychainSettings } = await loadModules();

        await keychainSettings.setPassword(PASSWORD, keychainEntries());

        expect(keychainSettings.takeReports()).toEqual([]);
    });

    it('reports nothing for a check that finds every secret sealed', async () => {
        const first = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        await first.keychainSettings.setPassword(PASSWORD, entries);

        // A new process lists the entries again at its first check.
        const { keychainSettings } = await loadModules();
        expect(await keychainSettings.checkPassword(PASSWORD, SETTINGS, entries)).toBe(true);

        expect(keychainSettings.takeReports()).toEqual([]);
    });

    it('reports an item that cannot be read', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        entries.unreadable = 1;

        await keychainSettings.setPassword(PASSWORD, entries);

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'secret_not_read' }
        ]);
    });

    it('reports a secret that could not be written, ahead of one that could not be read', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE, 'Wallet-b': PHRASE });
        entries.unreadable = 1;
        const write = entries.write;
        entries.write = async (account: string, value: string) => {
            if (account === 'Wallet-b') throw new Error('refused');
            await write(account, value);
        };

        await keychainSettings.setPassword(PASSWORD, entries);

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'secret_not_saved' }
        ]);
    });

    it('reports a keychain that cannot be listed', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        entries.list = async () => {
            throw new Error('no keychain');
        };

        await keychainSettings.setPassword(PASSWORD, entries);

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'keychain_unavailable' }
        ]);
    });

    it('reports a key record that could not be stored', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        entries.writeKeyCopy = async () => {
            throw new Error('refused');
        };

        await expect(keychainSettings.setPassword(PASSWORD, entries)).rejects.toThrow();

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'key_not_saved' }
        ]);
        expect(entries.values.get('Wallet-a')).toBe(PHRASE);
    });

    it('reports a stored secret that does not open', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        await keychainSettings.setPassword(PASSWORD, entries);
        const key = keychainSettings.authorize(SETTINGS);
        keychainSettings.takeReports();
        const sealed = entries.values.get('Wallet-a')!;
        const damaged = sealed.slice(0, -6) + (sealed.endsWith('AAAAAA') ? 'BBBBBB' : 'AAAAAA');

        await expect(keychainSettings.open(damaged, key)).rejects.toThrow();

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'secret_not_opened' }
        ]);
    });

    it('reports a new secret whose write cannot be confirmed', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword(PASSWORD, entries);
        const key = keychainSettings.authorize(SETTINGS)!;
        entries.read = async () => null;

        await expect(
            keychainSettings.storeSecret('Wallet-new', PHRASE, key, entries)
        ).rejects.toThrow();

        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'secret_not_saved' }
        ]);
    });

    it('holds nothing but the fixed values', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': PHRASE });
        entries.unreadable = 1;
        await keychainSettings.setPassword(PASSWORD, entries);
        expect(await keychainSettings.checkPassword('Wrong-guess-77', SETTINGS, entries)).toBe(
            false
        );

        for (const report of keychainSettings.takeReports()) {
            expect(Object.keys(report).sort()).toEqual(
                report.outcome === 'done' ? ['outcome'] : ['error', 'outcome']
            );
        }
    });
});
