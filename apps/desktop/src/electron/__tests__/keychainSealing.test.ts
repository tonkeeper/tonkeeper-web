import { beforeEach, describe, expect, it, vi } from 'vitest';

const stores = vi.hoisted(() => new Map<string, Map<string, unknown>>());
const sealing = vi.hoisted(() => ({ broken: false }));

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
    }
}));

// A sealing step that returns something which opens to another value: the
// case every write of a sealed form must catch before it replaces anything.
vi.mock('@tonkeeper/core/dist/service/cryptoService', async importOriginal => {
    const real = await importOriginal<
        typeof import('@tonkeeper/core/dist/service/cryptoService')
    >();
    return {
        ...real,
        encrypt: (value: string, secret: string) =>
            real.encrypt(sealing.broken ? `${value} ` : value, secret)
    };
});

vi.setConfig({ testTimeout: 30_000 });

const loadSettings = async () => {
    vi.resetModules();
    return (await import('../keychainSettings')).keychainSettings;
};

const keychainEntries = (initial: Record<string, string> = {}) => {
    const values = new Map(Object.entries(initial));
    const entries = {
        values,
        keyCopy: null as string | null,
        list: async () => ({
            entries: [...values].map(([account, value]) => ({ account, value })),
            unreadable: 0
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

const savedState = () =>
    stores.get('keychain-settings')?.get('state') as Record<string, unknown> | undefined;

const SETTINGS = { operation: 'settings' } as const;
const READ_A = { operation: 'get', key: 'a' } as const;

describe('a sealed form that does not open again', () => {
    beforeEach(() => {
        stores.clear();
        sealing.broken = false;
    });

    it('sets no password and changes no entry', async () => {
        const keychainSettings = await loadSettings();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        sealing.broken = true;

        await expect(keychainSettings.setPassword('1234', entries)).rejects.toThrow(
            'Sealed value does not open'
        );

        expect(keychainSettings.getSecurity().password).toBe(false);
        expect(savedState()?.sealedKey).toBeUndefined();
        expect(entries.keyCopy).toBeNull();
        expect(entries.values.get('Wallet-a')).toBe('word one two');
    });

    it('keeps a stored secret as it was and leaves the sealing pending', async () => {
        const keychainSettings = await loadSettings();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        entries.values.set('Wallet-a', 'word one two');
        sealing.broken = true;

        const restarted = await loadSettings();
        // The password still opens the key: opening needs no sealing step.
        expect(await restarted.checkPassword('1234', READ_A, entries)).toBe(true);

        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(restarted.getSecurity().encryptionPending).toBe(true);
        expect(await restarted.open('word one two', restarted.authorize(READ_A))).toBe(
            'word one two'
        );
    });

    it('does not replace the record that the old password opens', async () => {
        const keychainSettings = await loadSettings();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const sealedKey = savedState()?.sealedKey;
        await keychainSettings.checkPassword('1234', undefined, entries);
        sealing.broken = true;

        await expect(keychainSettings.setPassword('5678', entries)).rejects.toThrow(
            'Sealed value does not open'
        );

        sealing.broken = false;
        expect(savedState()?.sealedKey).toBe(sealedKey);
        expect(entries.keyCopy).toBe(sealedKey);
        expect(await keychainSettings.checkPassword('5678', undefined, entries)).toBe(false);
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
    });

    it('does not replace a stored secret, and stores no new one', async () => {
        const keychainSettings = await loadSettings();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const key = keychainSettings.authorize(SETTINGS)!;
        const previous = entries.values.get('Wallet-a');
        sealing.broken = true;

        await expect(
            keychainSettings.storeSecret('Wallet-a', 'other words', key, entries)
        ).rejects.toThrow('Sealed value does not open');
        await expect(
            keychainSettings.storeSecret('Wallet-b', 'new words', key, entries)
        ).rejects.toThrow('Sealed value does not open');

        expect(entries.values.get('Wallet-a')).toBe(previous);
        expect(entries.values.has('Wallet-b')).toBe(false);
    });
});
