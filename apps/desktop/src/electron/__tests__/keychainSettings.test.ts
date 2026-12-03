import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { passwordRetryDelay } from '../../libs/keychainErrors';

const stores = vi.hoisted(() => new Map<string, Map<string, unknown>>());
const promptTouchID = vi.hoisted(() => vi.fn<(reason: string) => Promise<void>>());

vi.mock('electron', () => ({
    systemPreferences: { promptTouchID }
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

const biometry = vi.hoisted(() => ({
    available: false,
    invalidated: false,
    forgotten: false,
    opened: [] as string[]
}));

vi.mock('../biometryKeyStore', () => {
    class BiometryKeyInvalidatedError extends Error {}
    return {
        BiometryKeyInvalidatedError,
        biometryKeyStore: {
            isAvailable: () => biometry.available,
            seal: async (key: string) => {
                biometry.forgotten = false;
                return `bio:${key}`;
            },
            canOpen: () => !biometry.forgotten,
            open: async (sealed: string, reason: string) => {
                if (biometry.invalidated) {
                    throw new BiometryKeyInvalidatedError();
                }
                biometry.opened.push(reason);
                return sealed.slice('bio:'.length);
            }
        }
    };
});

// Every seal and open derives a key with a deliberately slow function.
vi.setConfig({ testTimeout: 30_000 });

const loadModules = async () => {
    vi.resetModules();
    const { keychainSettings } = await import('../keychainSettings');
    const { rendererStorage, mainStorage } = await import('../storageService');
    return { keychainSettings, rendererStorage, mainStorage };
};

const sha256Hex = async (value: string) => {
    const { createHash } = await import('crypto');
    return createHash('sha256').update(value).digest('hex');
};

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

const savedState = () =>
    stores.get('keychain-settings')?.get('state') as Record<string, unknown> | undefined;

const resetMocks = () => {
    stores.clear();
    promptTouchID.mockReset();
    promptTouchID.mockResolvedValue(undefined);
    biometry.available = false;
    biometry.invalidated = false;
    biometry.forgotten = false;
    biometry.opened = [];
    vi.useRealTimers();
};

const SETTINGS = { operation: 'settings' } as const;
const READ_A = { operation: 'get', key: 'a' } as const;

describe('keychainSettings', () => {
    beforeEach(resetMocks);

    it('reports no password and no biometry by default', async () => {
        const { keychainSettings } = await loadModules();
        expect(keychainSettings.getSecurity()).toEqual({
            biometry: false,
            password: false,
            encryptionPending: false,
            passwordResetWithBiometry: false
        });
    });

    it('checks a stored password', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        expect(keychainSettings.getSecurity().password).toBe(true);
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
        expect(await keychainSettings.checkPassword('4321', undefined, entries)).toBe(false);
    });

    it('keeps nothing derived from the password but the sealed key', async () => {
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries());

        const state = stores.get('keychain-settings')?.get('state') as Record<string, unknown>;
        expect(Object.keys(state)).toEqual(['sealedKey']);
        expect(String(state.sealedKey).startsWith('v2:')).toBe(true);
    });

    it('picks up settings saved by earlier versions', async () => {
        const passwordHash = await sha256Hex('1234');
        stores.set(
            'config',
            new Map<string, unknown>([
                [AppKey.KEYCHAIN_SETTINGS, { passwordHash, biometryEnabled: true }]
            ])
        );

        const { keychainSettings, mainStorage } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });

        expect(keychainSettings.getSecurity()).toEqual({
            biometry: false,
            password: true,
            encryptionPending: true,
            passwordResetWithBiometry: false
        });
        expect(await keychainSettings.checkPassword('4321', READ_A, entries)).toBe(false);
        expect(entries.values.get('Wallet-a')).toBe('word one two');

        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(await mainStorage.get(AppKey.KEYCHAIN_SETTINGS)).toBeNull();
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);

        const state = stores.get('keychain-settings')?.get('state') as Record<string, unknown>;
        expect(state.passwordHash).toBeUndefined();

        const sealed = entries.values.get('Wallet-a')!;
        expect(sealed.startsWith('v2:')).toBe(true);
        const key = keychainSettings.authorize(READ_A);
        expect(await keychainSettings.open(sealed, key)).toBe('word one two');
    });

    it('is out of reach of renderer storage', async () => {
        const { keychainSettings, rendererStorage } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries());

        await expect(rendererStorage.get(AppKey.KEYCHAIN_SETTINGS)).rejects.toThrow();
        await expect(rendererStorage.set(AppKey.KEYCHAIN_SETTINGS, {})).rejects.toThrow();
        await expect(
            rendererStorage.setBatch({ [AppKey.KEYCHAIN_SETTINGS]: {} })
        ).rejects.toThrow();
        await expect(rendererStorage.delete(AppKey.KEYCHAIN_SETTINGS)).rejects.toThrow();

        await rendererStorage.clear();
        expect(keychainSettings.getSecurity().password).toBe(true);
    });
});

describe('keychainSettings password reset with biometry', () => {
    beforeEach(resetMocks);

    const legacyProfile = async (biometryEnabled = true) => {
        const passwordHash = await sha256Hex('1234');
        stores.set(
            'config',
            new Map<string, unknown>([
                [AppKey.KEYCHAIN_SETTINGS, { passwordHash, biometryEnabled }]
            ])
        );
        biometry.available = true;
        const { keychainSettings } = await loadModules();
        return { keychainSettings, entries: keychainEntries({ 'Wallet-a': 'word one two' }) };
    };

    it('is offered for a password from an earlier version that had biometry on', async () => {
        const { keychainSettings } = await legacyProfile();
        expect(keychainSettings.getSecurity().passwordResetWithBiometry).toBe(true);
    });

    it('is not offered when biometry was off there', async () => {
        const { keychainSettings } = await legacyProfile(false);
        expect(keychainSettings.getSecurity().passwordResetWithBiometry).toBe(false);
    });

    it('sets a new password after the biometry check and seals the secrets with it', async () => {
        const { keychainSettings, entries } = await legacyProfile();

        await keychainSettings.confirmPasswordResetWithBiometry('reason', entries);
        expect(promptTouchID).toHaveBeenCalledTimes(1);
        await keychainSettings.resetPasswordWithBiometry('5678', entries);

        expect(promptTouchID).toHaveBeenCalledTimes(1);
        const sealed = entries.values.get('Wallet-a')!;
        expect(sealed.startsWith('v2:')).toBe(true);
        expect(savedState()?.passwordHash).toBeUndefined();
        expect(keychainSettings.getSecurity()).toEqual({
            biometry: true,
            password: true,
            encryptionPending: false,
            passwordResetWithBiometry: false
        });
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(false);
        expect(await keychainSettings.checkPassword('5678', READ_A, entries)).toBe(true);
        expect(await keychainSettings.open(sealed, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
    });

    it('changes nothing when the biometry check fails', async () => {
        const { keychainSettings, entries } = await legacyProfile();
        promptTouchID.mockRejectedValueOnce(new Error('cancelled'));

        await expect(
            keychainSettings.confirmPasswordResetWithBiometry('reason', entries)
        ).rejects.toThrow('cancelled');
        await expect(keychainSettings.resetPasswordWithBiometry('5678', entries)).rejects.toThrow(
            'Authorization required'
        );

        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(savedState()?.sealedKey).toBeUndefined();
        expect(keychainSettings.getSecurity().passwordResetWithBiometry).toBe(true);
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
    });

    it('is refused without a prompt once anything is sealed', async () => {
        const { keychainSettings, entries } = await legacyProfile();
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);

        await expect(
            keychainSettings.confirmPasswordResetWithBiometry('reason', entries)
        ).rejects.toThrow('not available');

        expect(promptTouchID).not.toHaveBeenCalled();
        expect(await keychainSettings.checkPassword('5678', READ_A, entries)).toBe(false);
    });

    it('is refused without a prompt when biometry was off there', async () => {
        const { keychainSettings, entries } = await legacyProfile(false);

        await expect(
            keychainSettings.confirmPasswordResetWithBiometry('reason', entries)
        ).rejects.toThrow('not available');

        expect(promptTouchID).not.toHaveBeenCalled();
        expect(entries.values.get('Wallet-a')).toBe('word one two');
    });

    it('is refused without a prompt for a profile with no password', async () => {
        biometry.available = true;
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });

        await expect(
            keychainSettings.confirmPasswordResetWithBiometry('reason', entries)
        ).rejects.toThrow('not available');
        expect(promptTouchID).not.toHaveBeenCalled();
    });

    it('needs the Touch ID check first and takes the new password only once after it', async () => {
        const { keychainSettings, entries } = await legacyProfile();

        await expect(keychainSettings.resetPasswordWithBiometry('5678', entries)).rejects.toThrow(
            'Authorization required'
        );
        expect(entries.values.get('Wallet-a')).toBe('word one two');

        await keychainSettings.confirmPasswordResetWithBiometry('reason', entries);
        await keychainSettings.resetPasswordWithBiometry('5678', entries);
        await expect(keychainSettings.resetPasswordWithBiometry('9999', entries)).rejects.toThrow(
            'Authorization required'
        );
        expect(await keychainSettings.checkPassword('5678', READ_A, entries)).toBe(true);
    });

    it('does not take the new password once the Touch ID check is too old', async () => {
        const { keychainSettings, entries } = await legacyProfile();
        await keychainSettings.confirmPasswordResetWithBiometry('reason', entries);
        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 5 * 60_000 + 1);
        try {
            await expect(
                keychainSettings.resetPasswordWithBiometry('5678', entries)
            ).rejects.toThrow('Authorization required');
        } finally {
            clock.mockRestore();
        }
        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(keychainSettings.getSecurity().passwordResetWithBiometry).toBe(true);
    });
});

describe('keychainSettings stored secrets', () => {
    beforeEach(resetMocks);

    it('seals the entries already stored when the first password is set', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two', 'Wallet-b': 'beef' });

        await keychainSettings.setPassword('1234', entries);

        const sealedA = entries.values.get('Wallet-a')!;
        const sealedB = entries.values.get('Wallet-b')!;
        expect(sealedA.startsWith('v2:')).toBe(true);
        expect(sealedB.startsWith('v2:')).toBe(true);

        await keychainSettings.checkPassword('1234', READ_A, entries);
        expect(await keychainSettings.open(sealedA, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
    });

    it('lists the keychain once when nothing is left to seal', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const list = entries.list;
        let listed = 0;
        entries.list = async () => {
            listed += 1;
            return list();
        };

        await keychainSettings.setPassword('1234', entries);
        expect(listed).toBe(1);
        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(listed).toBe(1);
    });

    it('leaves sealed entries as they are on later checks', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const sealed = entries.values.get('Wallet-a');

        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(entries.values.get('Wallet-a')).toBe(sealed);
    });

    it('seals an entry left over from an interrupted run after a restart', async () => {
        const entries = keychainEntries();
        await (await loadModules()).keychainSettings.setPassword('1234', entries);
        entries.values.set('Wallet-a', 'word one two');

        const { keychainSettings } = await loadModules();
        await keychainSettings.checkPassword('1234', READ_A, entries);

        const sealed = entries.values.get('Wallet-a')!;
        expect(sealed.startsWith('v2:')).toBe(true);
        expect(await keychainSettings.open(sealed, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
    });

    it('returns an entry that is not sealed yet as it is', async () => {
        const { keychainSettings } = await loadModules();
        expect(await keychainSettings.open('word one two', undefined)).toBe('word one two');
    });

    it('does not open a sealed entry without the key', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);

        await expect(
            keychainSettings.open(entries.values.get('Wallet-a')!, undefined)
        ).rejects.toThrow('Authorization required');
    });

    it('refuses to write a secret before a password exists', async () => {
        const { keychainSettings } = await loadModules();
        expect(() => keychainSettings.authorizeWrite('a', true)).toThrow('Password required');
    });

    it('lets the write that asked for the first password go through', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        const key = keychainSettings.authorizeWrite('a', true);
        await keychainSettings.storeSecret('Wallet-a', 'word one two', key, entries);
        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
        expect(() => keychainSettings.authorizeWrite('a', true)).toThrow('Authorization required');
    });

    it('replaces an existing entry only after a check made for it', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        expect(() => keychainSettings.authorizeWrite('a', false)).toThrow('Authorization required');

        await keychainSettings.checkPassword('1234', { operation: 'set', key: 'a' }, entries);
        expect(() => keychainSettings.authorizeWrite('a', false)).not.toThrow();
    });

    it('keeps sealed entries readable after a password change', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const sealed = entries.values.get('Wallet-a')!;

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setPassword('5678', entries);

        expect(entries.values.get('Wallet-a')).toBe(sealed);
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(false);
        expect(await keychainSettings.checkPassword('5678', READ_A, entries)).toBe(true);
        expect(await keychainSettings.open(sealed, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
    });

    it('creates one key when two password checks overlap', async () => {
        const passwordHash = await sha256Hex('1234');
        stores.set(
            'config',
            new Map<string, unknown>([[AppKey.KEYCHAIN_SETTINGS, { passwordHash }]])
        );
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });

        const results = await Promise.all([
            keychainSettings.checkPassword('1234', READ_A, entries),
            keychainSettings.checkPassword('1234', READ_A, entries)
        ]);
        expect(results).toEqual([true, true]);

        const sealed = entries.values.get('Wallet-a')!;
        expect(await keychainSettings.open(sealed, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
        expect(await keychainSettings.open(sealed, keychainSettings.authorize(READ_A))).toBe(
            'word one two'
        );
    });
});

describe('keychainSettings key copy', () => {
    beforeEach(resetMocks);

    it('keeps a copy of the sealed key with the secrets', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        expect(entries.keyCopy).toBe(savedState()?.sealedKey);

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setPassword('5678', entries);
        expect(entries.keyCopy).toBe(savedState()?.sealedKey);
    });

    it('sets no password when the copy cannot be stored', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        entries.writeKeyCopy = async () => undefined;

        await expect(keychainSettings.setPassword('1234', entries)).rejects.toThrow();
        expect(keychainSettings.getSecurity().password).toBe(false);
        expect(entries.values.get('Wallet-a')).toBe('word one two');
    });

    it('opens sealed entries again after the settings are lost', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        stores.get('keychain-settings')?.clear();

        await keychainSettings.recover(entries);
        expect(keychainSettings.getSecurity().password).toBe(true);

        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('does not let a lost settings file be replaced by a new key', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const sealed = entries.values.get('Wallet-a');
        keychainSettings.authorize(SETTINGS);
        stores.get('keychain-settings')?.clear();

        await expect(keychainSettings.setPassword('5678', entries)).rejects.toThrow(
            'Authorization required'
        );
        expect(entries.values.get('Wallet-a')).toBe(sealed);
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
    });

    it('ignores a leftover copy when no sealed entry is stored', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        stores.get('keychain-settings')?.clear();

        await keychainSettings.recover(entries);
        expect(keychainSettings.getSecurity().password).toBe(false);
    });

    it('brings back a copy that went missing on the first check after a restart', async () => {
        const entries = keychainEntries();
        await (await loadModules()).keychainSettings.setPassword('1234', entries);
        entries.keyCopy = null;

        const { keychainSettings } = await loadModules();
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(entries.keyCopy).toBe(savedState()?.sealedKey);
    });

    it('reads the copy once per process', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        const readKeyCopy = entries.readKeyCopy;
        let reads = 0;
        entries.readKeyCopy = async () => {
            reads += 1;
            return readKeyCopy();
        };

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(reads).toBe(0);
    });

    it('keeps a copy that differs while the checked key does not open the entries', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const copy = entries.keyCopy;

        // Settings from another key, e.g. a file put back from an older state.
        const other = keychainEntries();
        stores.get('keychain-settings')?.clear();
        await keychainSettings.setPassword('1234', other);

        const restarted = (await loadModules()).keychainSettings;
        expect(await restarted.checkPassword('1234', undefined, entries)).toBe(true);
        expect(entries.keyCopy).toBe(copy);
    });

    it('creates no new key while sealed entries wait for theirs', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);
        const copy = entries.keyCopy;
        stores.get('keychain-settings')?.clear();

        const list = entries.list;
        let failures = 1;
        entries.list = async () => {
            if (failures > 0) {
                failures -= 1;
                throw new Error('busy');
            }
            return list();
        };

        await expect(keychainSettings.setPassword('5678', entries)).rejects.toThrow();
        expect(entries.keyCopy).toBe(copy);
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
    });

    it('keeps the copy when the keychain cannot be listed on reset', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        const copy = entries.keyCopy;
        stores.get('keychain-settings')?.clear();
        entries.list = async () => {
            throw new Error('busy');
        };

        await keychainSettings.reset(entries);
        expect(entries.keyCopy).toBe(copy);
    });

    it('still resets when the copy cannot be removed', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        entries.writeKeyCopy = async () => {
            throw new Error('denied');
        };

        await keychainSettings.reset(entries);
        expect(keychainSettings.getSecurity().password).toBe(false);
    });

    it('accepts a password from an earlier version when its key cannot be stored yet', async () => {
        const passwordHash = await sha256Hex('1234');
        stores.set(
            'config',
            new Map<string, unknown>([[AppKey.KEYCHAIN_SETTINGS, { passwordHash }]])
        );
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const writeKeyCopy = entries.writeKeyCopy;
        entries.writeKeyCopy = async () => {
            throw new Error('denied');
        };

        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(
            await keychainSettings.open('word one two', keychainSettings.authorize(READ_A))
        ).toBe('word one two');
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);

        await keychainSettings.checkPassword('1234', { operation: 'set', key: 'b' }, entries);
        expect(() => keychainSettings.authorizeWrite('b', true)).toThrow('Password required');

        entries.writeKeyCopy = writeKeyCopy;
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
    });

    it('keeps an entry as it was when its sealed form is not stored', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const write = entries.write;
        entries.write = async (account: string, value: string) =>
            write(account, value.startsWith('v2:') ? 'damaged' : value);

        await keychainSettings.setPassword('1234', entries);
        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
    });
});

describe('keychainSettings writes of one secret', () => {
    beforeEach(resetMocks);

    const withPassword = async (initial: Record<string, string> = {}) => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries(initial);
        await keychainSettings.setPassword('1234', entries);
        const key = keychainSettings.authorize(SETTINGS)!;
        return { keychainSettings, entries, key };
    };

    it('stores a new secret sealed, and it opens to the same value', async () => {
        const { keychainSettings, entries, key } = await withPassword();

        await keychainSettings.storeSecret('Wallet-a', 'word one two', key, entries);

        const stored = entries.values.get('Wallet-a')!;
        expect(stored.startsWith('v2:')).toBe(true);
        expect(await keychainSettings.open(stored, key)).toBe('word one two');
    });

    it('leaves no entry behind when a new secret cannot be confirmed as stored', async () => {
        const { keychainSettings, entries, key } = await withPassword();
        const write = entries.write;
        entries.write = async (account: string) => write(account, 'damaged');

        await expect(
            keychainSettings.storeSecret('Wallet-a', 'word one two', key, entries)
        ).rejects.toThrow('Keychain entry was not stored');
        expect(entries.values.has('Wallet-a')).toBe(false);
    });

    it('keeps the previous secret when its replacement cannot be confirmed as stored', async () => {
        const { keychainSettings, entries, key } = await withPassword({
            'Wallet-a': 'word one two'
        });
        const previous = entries.values.get('Wallet-a')!;
        const write = entries.write;
        entries.write = async (account: string, value: string) =>
            write(account, value === previous ? value : 'damaged');

        await expect(
            keychainSettings.storeSecret('Wallet-a', 'other words', key, entries)
        ).rejects.toThrow('Keychain entry was not stored');
        expect(entries.values.get('Wallet-a')).toBe(previous);
        expect(await keychainSettings.open(previous, key)).toBe('word one two');
    });

    it('keeps the previous secret when the write itself fails', async () => {
        const { keychainSettings, entries, key } = await withPassword({
            'Wallet-a': 'word one two'
        });
        const previous = entries.values.get('Wallet-a');
        entries.write = async () => {
            throw new Error('denied');
        };

        await expect(
            keychainSettings.storeSecret('Wallet-a', 'other words', key, entries)
        ).rejects.toThrow('denied');
        expect(entries.values.get('Wallet-a')).toBe(previous);
    });
});

describe('keychainSettings password change', () => {
    beforeEach(resetMocks);

    it('leaves the old password working when the change stops after the keychain copy', async () => {
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const first = (await loadModules()).keychainSettings;
        await first.setPassword('1234', entries);
        const sealedKey = savedState()?.sealedKey;
        await first.checkPassword('1234', undefined, entries);

        // The copy takes the new record, then the change stops before the settings do.
        const readKeyCopy = entries.readKeyCopy;
        entries.readKeyCopy = async () => {
            throw new Error('stopped');
        };
        await expect(first.setPassword('5678', entries)).rejects.toThrow('stopped');
        entries.readKeyCopy = readKeyCopy;
        expect(savedState()?.sealedKey).toBe(sealedKey);
        expect(entries.keyCopy).not.toBe(sealedKey);

        const { keychainSettings } = await loadModules();
        expect(await keychainSettings.checkPassword('5678', undefined, entries)).toBe(false);
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(entries.keyCopy).toBe(sealedKey);
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('does not touch the stored secrets', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two', 'Wallet-b': 'beef' });
        await keychainSettings.setPassword('1234', entries);
        const before = new Map(entries.values);
        let writes = 0;
        const write = entries.write;
        entries.write = async (account: string, value: string) => {
            writes += 1;
            return write(account, value);
        };

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setPassword('5678', entries);

        expect(writes).toBe(0);
        expect([...entries.values]).toEqual([...before]);
    });

    it('can be repeated, and every earlier password stops working', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('p-0', entries);
        keychainSettings.authorize(SETTINGS);

        for (let i = 1; i <= 3; i++) {
            expect(await keychainSettings.checkPassword(`p-${i - 1}`, undefined, entries)).toBe(
                true
            );
            await keychainSettings.setPassword(`p-${i}`, entries);
        }

        for (const old of ['p-0', 'p-1', 'p-2']) {
            expect(await keychainSettings.checkPassword(old, undefined, entries)).toBe(false);
        }
        expect(await keychainSettings.checkPassword('p-3', READ_A, entries)).toBe(true);
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('drops a password record that a build from before the key added', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        const state = savedState()!;
        stores.get('keychain-settings')?.set('state', { ...state, passwordHash: 'left-over' });

        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
        expect(savedState()?.passwordHash).toBeUndefined();
        expect(savedState()?.sealedKey).toBe(state.sealedKey);
    });
});

describe('keychainSettings unfinished sealing', () => {
    beforeEach(resetMocks);

    const failingWrites = (entries: ReturnType<typeof keychainEntries>) => {
        const write = entries.write;
        const state = { failing: true };
        entries.write = async (account: string, value: string) => {
            if (state.failing && value.startsWith('v2:')) throw new Error('denied');
            return write(account, value);
        };
        return state;
    };

    it('reports nothing pending after a first password that sealed everything', async () => {
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries({ 'Wallet-a': 'word one two' }));

        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
        expect(savedState()?.sealPending).toBeUndefined();
    });

    it('stays pending when the first password could not seal an entry', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two', 'Wallet-b': 'beef' });
        failingWrites(entries);

        await keychainSettings.setPassword('1234', entries);

        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(keychainSettings.getSecurity()).toMatchObject({
            password: true,
            encryptionPending: true
        });
        expect(savedState()?.sealPending).toBe(true);
    });

    it('keeps the pending state over restarts and clears it once a check seals the rest', async () => {
        const entries = keychainEntries({ 'Wallet-a': 'word one two', 'Wallet-b': 'beef' });
        const writes = failingWrites(entries);
        await (await loadModules()).keychainSettings.setPassword('1234', entries);

        const restarted = (await loadModules()).keychainSettings;
        expect(restarted.getSecurity().encryptionPending).toBe(true);

        await restarted.checkPassword('1234', undefined, entries);
        expect(restarted.getSecurity().encryptionPending).toBe(true);

        writes.failing = false;
        const { keychainSettings } = await loadModules();
        await keychainSettings.checkPassword('1234', READ_A, entries);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
        expect(savedState()?.sealPending).toBeUndefined();
        expect(entries.values.get('Wallet-b')?.startsWith('v2:')).toBe(true);
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('is pending from the moment the key exists, so a stop before the pass is not lost', async () => {
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const list = entries.list;
        entries.list = async () => {
            throw new Error('stopped');
        };
        await (await loadModules()).keychainSettings.setPassword('1234', entries);
        expect(savedState()?.sealPending).toBe(true);
        expect(entries.values.get('Wallet-a')).toBe('word one two');

        entries.list = list;
        const { keychainSettings } = await loadModules();
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
    });

    it('stays pending while the keychain holds an item it could not read', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        entries.unreadable = 1;

        await keychainSettings.setPassword('1234', entries);
        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);

        entries.unreadable = 0;
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
    });

    it('turns pending again when a later pass finds an entry it cannot seal', async () => {
        const entries = keychainEntries();
        await (await loadModules()).keychainSettings.setPassword('1234', entries);
        expect(savedState()?.sealPending).toBeUndefined();

        entries.values.set('Wallet-a', 'word one two');
        failingWrites(entries);
        const { keychainSettings } = await loadModules();
        await keychainSettings.checkPassword('1234', undefined, entries);

        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
        expect(savedState()?.sealPending).toBe(true);
    });

    it('repeats the pass on a biometry check as well', async () => {
        biometry.available = true;
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const writes = failingWrites(entries);
        const first = (await loadModules()).keychainSettings;
        await first.setPassword('1234', entries);
        await first.setBiometry(true);
        expect(first.getSecurity().encryptionPending).toBe(true);

        writes.failing = false;
        const { keychainSettings } = await loadModules();
        await keychainSettings.promptBiometry('reason', READ_A, entries);

        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
    });

    it('stops after three failed entries in a row and keeps the rest as they are', async () => {
        const stored = Object.fromEntries(
            ['a', 'b', 'c', 'd', 'e'].map(name => [`Wallet-${name}`, `word ${name}`])
        );
        const entries = keychainEntries(stored);
        failingWrites(entries);
        const write = entries.write;
        const attempts: string[] = [];
        entries.write = async (account: string, value: string) => {
            if (value.startsWith('v2:')) attempts.push(account);
            return write(account, value);
        };
        const { keychainSettings } = await loadModules();

        await keychainSettings.setPassword('1234', entries);

        expect(attempts).toEqual(['Wallet-a', 'Wallet-b', 'Wallet-c']);
        expect(Object.fromEntries(entries.values)).toEqual(stored);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
        expect(keychainSettings.takeReports()).toEqual([
            { outcome: 'error', error: 'secret_not_saved' }
        ]);
    });

    it('goes on past a single entry that fails', async () => {
        const entries = keychainEntries({
            'Wallet-a': 'word a',
            'Wallet-b': 'word b',
            'Wallet-c': 'word c'
        });
        const write = entries.write;
        entries.write = async (account: string, value: string) => {
            if (account === 'Wallet-a' && value.startsWith('v2:')) throw new Error('denied');
            return write(account, value);
        };
        const { keychainSettings } = await loadModules();

        await keychainSettings.setPassword('1234', entries);

        expect(entries.values.get('Wallet-a')).toBe('word a');
        expect(entries.values.get('Wallet-b')?.startsWith('v2:')).toBe(true);
        expect(entries.values.get('Wallet-c')?.startsWith('v2:')).toBe(true);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
    });

    it('does not repeat a pass that could not store an entry until the next start', async () => {
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        const writes = failingWrites(entries);
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', entries);

        writes.failing = false;
        expect(await keychainSettings.checkPassword('1234', READ_A, entries)).toBe(true);
        expect(entries.values.get('Wallet-a')).toBe('word one two');
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
        expect(
            await keychainSettings.open('word one two', keychainSettings.authorize(READ_A))
        ).toBe('word one two');

        const restarted = (await loadModules()).keychainSettings;
        await restarted.checkPassword('1234', undefined, entries);
        expect(entries.values.get('Wallet-a')?.startsWith('v2:')).toBe(true);
        expect(restarted.getSecurity().encryptionPending).toBe(false);
    });

    it('is pending after the key came back from its keychain copy', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        stores.get('keychain-settings')?.clear();

        await keychainSettings.recover(entries);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(true);
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(keychainSettings.getSecurity().encryptionPending).toBe(false);
    });
});

describe('keychainSettings.authorize', () => {
    beforeEach(resetMocks);

    it('passes when nothing is configured', async () => {
        const { keychainSettings } = await loadModules();
        expect(keychainSettings.authorize(READ_A)).toBeUndefined();
    });

    it('requires a check once a password is set', async () => {
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries());

        expect(() => keychainSettings.authorize(READ_A)).toThrow();
    });

    it('passes once per correct password', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        await keychainSettings.checkPassword('1234', READ_A, entries);
        expect(() => keychainSettings.authorize(READ_A)).not.toThrow();
        expect(() => keychainSettings.authorize(READ_A)).toThrow();
    });

    it('passes only the operation and key the check was made for', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);

        await keychainSettings.checkPassword('1234', READ_A, entries);
        expect(() => keychainSettings.authorize({ operation: 'get', key: 'b' })).toThrow();
        expect(() => keychainSettings.authorize({ operation: 'remove', key: 'a' })).toThrow();
        expect(() => keychainSettings.authorize({ operation: 'clear' })).toThrow();
        expect(() => keychainSettings.authorize(SETTINGS)).toThrow();
        expect(() => keychainSettings.authorize(READ_A)).not.toThrow();
    });

    it('treats a check without a scope as one for security settings', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.checkPassword('1234', { operation: 'get' }, entries);
        expect(() => keychainSettings.authorize(READ_A)).toThrow();
        expect(() => keychainSettings.authorize(SETTINGS)).not.toThrow();
        expect(() => keychainSettings.authorize(SETTINGS)).not.toThrow();
    });

    it('does not pass after a wrong password', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        await keychainSettings.checkPassword('4321', READ_A, entries);
        expect(() => keychainSettings.authorize(READ_A)).toThrow();
    });

    it('expires an unused check', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        await keychainSettings.checkPassword('1234', READ_A, entries);

        vi.useFakeTimers({ now: Date.now() + 31_000 });
        expect(() => keychainSettings.authorize(READ_A)).toThrow();
    });

    it('slows down repeated wrong passwords', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);

        for (let i = 0; i < 5; i++) {
            expect(await keychainSettings.checkPassword('0000', undefined, entries)).toBe(false);
        }
        const refusal = await keychainSettings
            .checkPassword('1234', undefined, entries)
            .catch((e: unknown) => e);
        const retryIn = passwordRetryDelay(refusal);
        expect(retryIn).toBeGreaterThan(0);
        expect(retryIn).toBeLessThanOrEqual(1_000);

        vi.useFakeTimers({ now: Date.now() + 1_000 });
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);
    });
});

describe('keychainSettings biometry', () => {
    beforeEach(resetMocks);

    const withBiometry = async () => {
        biometry.available = true;
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);
        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setBiometry(true);
        return { keychainSettings, entries };
    };

    it('reports whether a key store exists', async () => {
        const { keychainSettings } = await loadModules();
        expect(keychainSettings.canUseBiometry()).toBe(false);
        biometry.available = true;
        expect(keychainSettings.canUseBiometry()).toBe(true);
    });

    it('is enabled only after a check', async () => {
        biometry.available = true;
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);

        await expect(keychainSettings.setBiometry(true)).rejects.toThrow('Authorization required');

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setBiometry(true);
        expect(keychainSettings.getSecurity().biometry).toBe(true);
    });

    it('cannot be enabled before a password exists', async () => {
        biometry.available = true;
        const { keychainSettings } = await loadModules();
        await expect(keychainSettings.setBiometry(true)).rejects.toThrow('Password required');
    });

    it('opens a stored secret after the key store releases the key', async () => {
        const { keychainSettings, entries } = await withBiometry();

        await keychainSettings.promptBiometry('reason', READ_A, entries);

        expect(biometry.opened).toEqual(['reason']);
        expect(promptTouchID).not.toHaveBeenCalled();
        expect(() => keychainSettings.authorize({ operation: 'get', key: 'b' })).toThrow();
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('allows nothing when only the sensor was checked', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);

        await keychainSettings.promptBiometry('reason', READ_A, entries);

        expect(promptTouchID).toHaveBeenCalledWith('reason');
        expect(() => keychainSettings.authorize(READ_A)).toThrow();
    });

    it('falls back to the password once its key is no longer valid, then restores it', async () => {
        const { keychainSettings, entries } = await withBiometry();
        biometry.invalidated = true;

        await expect(keychainSettings.promptBiometry('reason', READ_A, entries)).rejects.toThrow();
        expect(keychainSettings.getSecurity().biometry).toBe(false);
        expect(() => keychainSettings.authorize(READ_A)).toThrow();

        biometry.invalidated = false;
        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(keychainSettings.getSecurity().biometry).toBe(true);
    });

    it('waits for the password when its key opens nothing, then works again', async () => {
        const { keychainSettings, entries } = await withBiometry();
        biometry.forgotten = true;

        expect(keychainSettings.getSecurity().biometry).toBe(false);
        await expect(keychainSettings.promptBiometry('reason', READ_A, entries)).rejects.toThrow(
            'Password required'
        );
        expect(biometry.opened).toEqual([]);
        expect(promptTouchID).not.toHaveBeenCalled();

        await keychainSettings.checkPassword('1234', undefined, entries);
        expect(keychainSettings.getSecurity().biometry).toBe(true);
        await keychainSettings.promptBiometry('reason', READ_A, entries);
        expect(() => keychainSettings.authorize(READ_A)).not.toThrow();
    });

    it('drops its key when turned off', async () => {
        const { keychainSettings, entries } = await withBiometry();

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.setBiometry(false);

        expect(keychainSettings.getSecurity().biometry).toBe(false);
        const state = stores.get('keychain-settings')?.get('state') as Record<string, unknown>;
        expect(state.biometryKey).toBeUndefined();
    });
});

describe('keychainSettings changes', () => {
    beforeEach(resetMocks);

    it('sets the first password without a check', async () => {
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries());
        expect(keychainSettings.getSecurity().password).toBe(true);
    });

    it('changes the password only after a check', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        keychainSettings.authorize(SETTINGS);

        await expect(keychainSettings.setPassword('5678', entries)).rejects.toThrow(
            'Authorization required'
        );
        expect(await keychainSettings.checkPassword('1234', undefined, entries)).toBe(true);

        await keychainSettings.setPassword('5678', entries);
        expect(await keychainSettings.checkPassword('5678', undefined, entries)).toBe(true);
    });

    it('keeps the settings while secrets are stored, even after a check', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries({ 'Wallet-a': 'word one two' });
        await keychainSettings.setPassword('1234', entries);

        await keychainSettings.checkPassword('1234', undefined, entries);
        await keychainSettings.reset(entries);

        expect(keychainSettings.getSecurity().password).toBe(true);
        await keychainSettings.checkPassword('1234', READ_A, entries);
        expect(
            await keychainSettings.open(
                entries.values.get('Wallet-a')!,
                keychainSettings.authorize(READ_A)
            )
        ).toBe('word one two');
    });

    it('still accepts the password when the keychain cannot be listed', async () => {
        const { keychainSettings } = await loadModules();
        await keychainSettings.setPassword('1234', keychainEntries());

        const unreadable = {
            ...keychainEntries(),
            list: async () => {
                throw new Error('denied');
            }
        };
        expect(await keychainSettings.checkPassword('1234', READ_A, unreadable)).toBe(true);
        expect(() => keychainSettings.authorize(READ_A)).not.toThrow();
    });

    it('resets without a check once no secrets are stored', async () => {
        const { keychainSettings } = await loadModules();
        const entries = keychainEntries();
        await keychainSettings.setPassword('1234', entries);
        expect(entries.keyCopy).not.toBeNull();

        await keychainSettings.reset(entries);

        expect(keychainSettings.getSecurity().password).toBe(false);
        expect(entries.keyCopy).toBeNull();
    });
});

describe('rendererStorage.clear', () => {
    beforeEach(() => {
        stores.clear();
    });

    it('removes renderer keys and keeps main-process keys', async () => {
        const { rendererStorage, mainStorage } = await loadModules();
        await rendererStorage.set(AppKey.ACCOUNTS, []);
        await mainStorage.set('cookie', {});

        await rendererStorage.clear();

        expect(await mainStorage.get(AppKey.ACCOUNTS)).toBeNull();
        expect(await mainStorage.get('cookie')).toEqual({});
    });
});
