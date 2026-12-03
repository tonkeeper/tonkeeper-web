import { createHash, randomBytes } from 'crypto';
import { systemPreferences } from 'electron';
import Store from 'electron-store';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { KeychainScope, KeychainSecurity } from '@tonkeeper/core/dist/AppSdk';
import { decrypt, encrypt, isV2EncryptedSecret } from '@tonkeeper/core/dist/service/cryptoService';
import {
    AUTHORIZATION_REQUIRED,
    PASSWORD_REQUIRED,
    passwordAttemptsLocked
} from '../libs/keychainErrors';
import { BiometryKeyInvalidatedError, biometryKeyStore } from './biometryKeyStore';
import {
    KeychainProtectionReport,
    reportProtectionDone,
    reportProtectionError,
    takeProtectionReports
} from './keychainReport';
import { electronStore } from './storageService';

interface KeychainSettingsState {
    /**
     * Random key every stored secret is sealed with, itself sealed with the
     * password. Opening it is the password check, and a password change
     * rewrites only this record. The keychain holds a copy next to the
     * secrets, so the record can be put back if this file is lost.
     */
    sealedKey?: string;
    /** The same key in a record only a biometry check can open. */
    biometryKey?: string;
    biometryEnabled?: boolean;
    /** Retired; replaced by `sealedKey` on the next password check. */
    passwordHash?: string;
    /**
     * No pass has confirmed yet that every stored secret is sealed. Set with
     * the key and by any pass that could not read or seal an entry; cleared
     * only by a pass that leaves none behind.
     */
    sealPending?: boolean;
}

/** Keychain entries that hold wallet secrets, and the copy of the sealed key kept with them. */
export interface StoredSecrets {
    remove(account: string): Promise<void>;
    /** `unreadable` counts keychain items whose value could not be read; they are not in `entries`. */
    list(): Promise<{ entries: { account: string; value: string }[]; unreadable: number }>;
    read(account: string): Promise<string | null>;
    write(account: string, value: string): Promise<void>;
    readKeyCopy(): Promise<string | null>;
    writeKeyCopy(sealedKey: string | null): Promise<void>;
}

const STATE_KEY = 'state';

const AUTHORIZATION_TTL_MS = 30_000;
const FREE_PASSWORD_ATTEMPTS = 5;
const MAX_PASSWORD_DELAY_MS = 60_000;
const KEY_BYTES = 32;

const store = new Store({ name: 'keychain-settings' });

const retiredPasswordHash = (password: string) =>
    createHash('sha256').update(password).digest('hex');

let legacyMoved = false;

const moveLegacySettings = () => {
    if (legacyMoved) return;
    legacyMoved = true;

    const legacy = electronStore.get(AppKey.KEYCHAIN_SETTINGS, null);
    if (legacy === null) return;
    if (!store.has(STATE_KEY)) {
        store.set(STATE_KEY, legacy);
    }
    electronStore.delete(AppKey.KEYCHAIN_SETTINGS);
};

const load = (): KeychainSettingsState => {
    moveLegacySettings();
    return (store.get(STATE_KEY, null) as KeychainSettingsState | null) ?? {};
};

const save = (state: KeychainSettingsState) => {
    store.set(STATE_KEY, JSON.parse(JSON.stringify(state)));
};

const without = (state: KeychainSettingsState, field: keyof KeychainSettingsState) => {
    const next = { ...state };
    delete next[field];
    return next;
};

/**
 * Changes to the key run one at a time: two overlapping ones could each
 * create a key and leave entries sealed with the one that was not kept.
 */
let queue: Promise<unknown> = Promise.resolve();

const inTurn = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation, operation);
    queue = result.catch(() => undefined);
    return result;
};

const isProtected = () => {
    const state = load();
    return !!state.sealedKey || !!state.passwordHash;
};

const SETTINGS_SCOPE: KeychainScope = { operation: 'settings' };

/** The scope arrives from the renderer, so its shape is checked here. */
const scopeId = (scope: unknown): string => {
    if (typeof scope === 'object' && scope !== null) {
        const { operation, key } = scope as { operation?: unknown; key?: unknown };
        if (
            (operation === 'get' || operation === 'set' || operation === 'remove') &&
            typeof key === 'string' &&
            key.length > 0
        ) {
            return `${operation}:${key}`;
        }
        if (operation === 'clear') {
            return 'clear';
        }
    }
    return 'settings';
};

/**
 * Each successful password or biometry check in this process allows exactly
 * one protected operation shortly after it: the one the check was made for,
 * on the same keychain entry. The check also yields the key, which lives
 * only as long as the allowance; it is absent only while a password from an
 * earlier version still waits for its key. The renderer's own prompts stay
 * the only UI while the decision is made here.
 */
interface Authorization {
    scope: string;
    key?: string;
    expiresAt: number;
}

let authorizations: Authorization[] = [];

const dropExpiredAuthorizations = () => {
    const now = Date.now();
    authorizations = authorizations.filter(({ expiresAt }) => expiresAt > now);
};

const grantAuthorization = (scope: unknown, key: string | undefined) => {
    authorizations.push({
        scope: scopeId(scope),
        key,
        expiresAt: Date.now() + AUTHORIZATION_TTL_MS
    });
    setTimeout(dropExpiredAuthorizations, AUTHORIZATION_TTL_MS + 1).unref?.();
};

const takeAuthorization = (scope: KeychainScope): Authorization | undefined => {
    dropExpiredAuthorizations();
    const index = authorizations.findIndex(grant => grant.scope === scopeId(scope));
    if (index === -1) {
        return undefined;
    }
    return authorizations.splice(index, 1)[0];
};

const openSealedKey = async (sealedKey: string, password: string) => {
    try {
        return await decrypt(sealedKey, password);
    } catch {
        return undefined;
    }
};

/**
 * Seals a value and proves that the result opens to it again. Nothing is
 * written anywhere in a sealed form that has not passed this.
 */
const sealVerified = async (value: string, secret: string) => {
    const sealed = await encrypt(value, secret);
    if ((await decrypt(sealed, secret)) !== value) {
        throw new Error('Sealed value does not open');
    }
    return sealed;
};

/**
 * The copy is written first: once anything is sealed with the key, the
 * keychain already holds what opens it. Both records are read back, so the
 * caller goes on only with a key that is known to be stored.
 */
const saveSealedKey = async (
    state: KeychainSettingsState,
    sealedKey: string,
    secrets: StoredSecrets
) => {
    keyCopyInLine = false;
    await secrets.writeKeyCopy(sealedKey);
    if ((await secrets.readKeyCopy()) !== sealedKey) {
        throw new Error('Sealed key copy was not stored');
    }
    save({ ...state, sealedKey });
    if (load().sealedKey !== sealedKey) {
        throw new Error('Sealed key was not saved');
    }
    keyCopyInLine = true;
};

const createKey = async (password: string, secrets: StoredSecrets) => {
    const key = randomBytes(KEY_BYTES).toString('base64');
    // Entries are sealed with this key only after its own sealed form is
    // shown to open with the password.
    const sealedKey = await sealVerified(key, password);
    const state = load();
    if (state.sealedKey) {
        throw new Error('Key already exists');
    }
    // A copy next to sealed entries is their key: it is never replaced by a
    // new one, also when the entries cannot be listed right now.
    const copy = await secrets.readKeyCopy();
    if (copy && isV2EncryptedSecret(copy)) {
        const { entries, unreadable } = await secrets.list();
        if (unreadable > 0 || entries.some(({ value }) => isV2EncryptedSecret(value))) {
            throw new Error('Sealed entries are waiting for their key');
        }
    }
    allEntriesSealed = false;
    sealingDeferred = false;
    await saveSealedKey(
        { ...without(state, 'passwordHash'), sealPending: true },
        sealedKey,
        secrets
    );
    return key;
};

/**
 * Puts the sealed key back from its keychain copy when the settings no
 * longer have it while sealed entries are still stored. Without sealed
 * entries a leftover copy opens nothing and is ignored.
 */
const recoverSealedKey = async (secrets: StoredSecrets) => {
    if (load().sealedKey) return;
    try {
        const copy = await secrets.readKeyCopy();
        if (!copy || !isV2EncryptedSecret(copy)) return;
        const { entries } = await secrets.list();
        if (!entries.some(({ value }) => isV2EncryptedSecret(value))) return;
        allEntriesSealed = false;
        save({ ...without(load(), 'passwordHash'), sealedKey: copy, sealPending: true });
        console.info('Restored the sealed key from its keychain copy');
    } catch (e) {
        console.error('Failed to look for the sealed key copy', e);
    }
};

const opensStoredEntries = async (key: string, secrets: StoredSecrets) => {
    const { entries } = await secrets.list();
    const sealed = entries.find(({ value }) => isV2EncryptedSecret(value));
    if (!sealed) return true;
    try {
        await decrypt(sealed.value, key);
        return true;
    } catch {
        return false;
    }
};

/**
 * Brings the copy in line with the settings after a check. A different
 * copy is replaced only when the checked key is shown to open the stored
 * entries: otherwise the copy may be the one record of their key. A failure
 * waits for the next check; a copy found in line is not read again by this
 * process.
 */
let keyCopyInLine = false;

const refreshKeyCopy = async (key: string, secrets: StoredSecrets) => {
    if (keyCopyInLine) return;
    const { sealedKey } = load();
    if (!sealedKey) return;
    try {
        const copy = await secrets.readKeyCopy();
        if (copy !== sealedKey) {
            if (copy !== null && !(await opensStoredEntries(key, secrets))) {
                console.error('The sealed key copy differs and is kept');
                return;
            }
            await secrets.writeKeyCopy(sealedKey);
        }
        keyCopyInLine = true;
    } catch (e) {
        console.error('Failed to refresh the sealed key copy', e);
    }
};

/**
 * Seals every entry that is still stored as written by earlier versions.
 * Each entry is replaced in a single write, and only after its sealed form
 * is shown to open again, so an interrupted run leaves every entry readable
 * and the next run picks up the rest. A failure here never decides the
 * operation that triggered the run; it leaves `sealPending` set, so the run
 * is repeated on a later check until one confirms that nothing is left.
 *
 * Listing reads every entry, so once a run has left nothing behind the
 * process does not list again: every later write is sealed already.
 */
let allEntriesSealed = false;

/**
 * Each sealed entry costs two slow key derivations before its write. A
 * keychain that refuses writes, e.g. one that is full, refuses every entry
 * that is left, so the run stops after a few failures in a row, and it is
 * not repeated until the app starts again.
 */
const MAX_FAILED_SEALS_IN_A_ROW = 3;
let sealingDeferred = false;

const recordSealing = (complete: boolean) => {
    allEntriesSealed = complete;
    const state = load();
    if (complete && state.sealPending) {
        save(without(state, 'sealPending'));
    } else if (!complete && !state.sealPending) {
        save({ ...state, sealPending: true });
    }
};

const sealStoredSecrets = async (key: string, secrets: StoredSecrets) => {
    if (allEntriesSealed || sealingDeferred) return;
    let entries: { account: string; value: string }[];
    let failed: boolean;
    try {
        const listed = await secrets.list();
        entries = listed.entries;
        failed = listed.unreadable > 0;
    } catch (e) {
        console.error('Failed to list keychain entries', e);
        recordSealing(false);
        reportProtectionError('keychain_unavailable');
        return;
    }
    const unreadable = failed;
    let sealedNow = 0;
    let notSaved = false;
    let failedInARow = 0;
    for (const { account, value } of entries) {
        if (isV2EncryptedSecret(value)) continue;
        try {
            const sealed = await sealVerified(value, key);
            await secrets.write(account, sealed);
            if ((await secrets.read(account)) !== sealed) {
                await secrets.write(account, value);
                throw new Error('Sealed value was not stored');
            }
            sealedNow += 1;
            failedInARow = 0;
        } catch (e) {
            failed = true;
            notSaved = true;
            failedInARow += 1;
            console.error(`Failed to seal keychain entry "${account}"`, e);
            if (failedInARow >= MAX_FAILED_SEALS_IN_A_ROW) {
                console.error('Stopped sealing keychain entries until the next start');
                break;
            }
        }
    }
    sealingDeferred = notSaved;
    recordSealing(!failed);
    // A pass that found every secret sealed already is the usual state and
    // is not reported.
    if (notSaved) {
        reportProtectionError('secret_not_saved');
    } else if (unreadable) {
        reportProtectionError('secret_not_read');
    } else if (sealedNow > 0) {
        reportProtectionDone();
    }
};

/**
 * An earlier version opened the secrets with biometry alone. Until anything
 * is sealed, a biometry check may stand in for that version's password, so a
 * user who forgot it is not locked out by the update.
 */
const canResetWithBiometry = (state: KeychainSettingsState) =>
    !state.sealedKey &&
    !!state.passwordHash &&
    !!state.biometryEnabled &&
    biometryKeyStore.isAvailable();

/**
 * A biometry check for a password reset lets the new password through for a
 * few minutes, enough to type it twice. The reset uses it up.
 */
const RESET_CHECK_TTL_MS = 5 * 60_000;
let resetCheckedUntil = 0;

const canOpenWithBiometry = (state: KeychainSettingsState) =>
    !!state.biometryEnabled && !!state.biometryKey && biometryKeyStore.canOpen(state.biometryKey);

/**
 * Runs after a password check so biometry works again when its record was
 * dropped or opens nothing any more, e.g. after a restart.
 */
const restoreBiometryKey = async (key: string) => {
    const state = load();
    if (!state.biometryEnabled || !biometryKeyStore.isAvailable() || canOpenWithBiometry(state)) {
        return;
    }
    try {
        save({ ...state, biometryKey: await biometryKeyStore.seal(key) });
    } catch (e) {
        console.error('Failed to restore the biometry key', e);
    }
};

let failedPasswordAttempts = 0;
let nextPasswordAttemptAt = 0;

const checkPassword = async (
    password: string,
    scope: unknown,
    secrets: StoredSecrets
): Promise<boolean> => {
    await recoverSealedKey(secrets);
    const state = load();
    if (!state.sealedKey && !state.passwordHash) {
        throw new Error('Password is not set');
    }
    if (Date.now() < nextPasswordAttemptAt) {
        throw new Error(passwordAttemptsLocked(nextPasswordAttemptAt - Date.now()));
    }

    let key: string | undefined;
    let isValid = false;
    if (typeof password === 'string') {
        if (state.sealedKey) {
            key = await openSealedKey(state.sealedKey, password);
            isValid = key !== undefined;
            // A build from before the key can add its own password record
            // to these settings; it has no use here and is not kept.
            if (isValid && state.passwordHash) {
                save(without(load(), 'passwordHash'));
            }
        } else if (retiredPasswordHash(password) === state.passwordHash) {
            isValid = true;
            // The password is right whether or not its key can be stored
            // now; without one the entries stay as they are until the next check.
            try {
                key = await createKey(password, secrets);
            } catch (e) {
                console.error('Failed to create the key', e);
                reportProtectionError('key_not_saved');
            }
        }
    }

    if (!isValid) {
        failedPasswordAttempts += 1;
        if (failedPasswordAttempts >= FREE_PASSWORD_ATTEMPTS) {
            const delay = Math.min(
                1000 * 2 ** (failedPasswordAttempts - FREE_PASSWORD_ATTEMPTS),
                MAX_PASSWORD_DELAY_MS
            );
            nextPasswordAttemptAt = Date.now() + delay;
        }
        return false;
    }

    failedPasswordAttempts = 0;
    nextPasswordAttemptAt = 0;
    if (key !== undefined) {
        await refreshKeyCopy(key, secrets);
        await sealStoredSecrets(key, secrets);
        await restoreBiometryKey(key);
    }
    grantAuthorization(scope, key);
    return true;
};

export const keychainSettings = {
    /** Runs before the security state is read, so a lost settings file does not read as no password. */
    recover: (secrets: StoredSecrets) => inTurn(() => recoverSealedKey(secrets)),

    getSecurity: (): KeychainSecurity => {
        const state = load();
        return {
            biometry: canOpenWithBiometry(state),
            password: !!state.sealedKey || !!state.passwordHash,
            encryptionPending: (!state.sealedKey && !!state.passwordHash) || !!state.sealPending,
            passwordResetWithBiometry: canResetWithBiometry(state)
        };
    },

    canUseBiometry: () => biometryKeyStore.isAvailable(),

    checkPassword: (password: string, scope: unknown, secrets: StoredSecrets): Promise<boolean> =>
        inTurn(() => checkPassword(password, scope, secrets)),

    /**
     * Enrolling biometry only confirms the sensor works; it opens nothing,
     * so it allows nothing either.
     */
    promptBiometry: async (reason: string, scope: unknown, secrets: StoredSecrets) => {
        const state = load();
        if (!state.biometryEnabled || !state.biometryKey) {
            await systemPreferences.promptTouchID(String(reason));
            return;
        }
        if (!biometryKeyStore.canOpen(state.biometryKey)) {
            throw new Error(PASSWORD_REQUIRED);
        }

        let key: string;
        try {
            key = await biometryKeyStore.open(state.biometryKey, String(reason));
        } catch (e) {
            if (e instanceof BiometryKeyInvalidatedError) {
                save(without(load(), 'biometryKey'));
            }
            throw e;
        }
        const opened = key;
        await inTurn(() => sealStoredSecrets(opened, secrets));
        grantAuthorization(scope, key);
    },

    /**
     * Returns the key for the allowed operation, or nothing while no
     * password is set and entries are stored as they are.
     */
    authorize: (scope: KeychainScope): string | undefined => {
        if (!isProtected()) {
            return undefined;
        }
        const granted = takeAuthorization(scope);
        if (granted === undefined) {
            throw new Error(AUTHORIZATION_REQUIRED);
        }
        return granted.key;
    },

    /**
     * A write always needs the key. An entry that does not exist yet can
     * neither read nor replace a stored secret, so any fresh check covers it.
     */
    authorizeWrite: (key: string, isNewEntry: boolean): string => {
        if (!isProtected()) {
            throw new Error(PASSWORD_REQUIRED);
        }
        const granted =
            takeAuthorization({ operation: 'set', key }) ??
            (isNewEntry ? takeAuthorization(SETTINGS_SCOPE) : undefined);
        if (granted === undefined) {
            throw new Error(AUTHORIZATION_REQUIRED);
        }
        if (granted.key === undefined) {
            throw new Error(PASSWORD_REQUIRED);
        }
        return granted.key;
    },

    /**
     * Writes one secret sealed. The entry ends up holding the new secret or,
     * when the write cannot be confirmed, exactly what it held before.
     */
    storeSecret: async (account: string, value: string, key: string, secrets: StoredSecrets) => {
        const previous = await secrets.read(account);
        const sealed = await sealVerified(value, key);
        await secrets.write(account, sealed);
        if ((await secrets.read(account)) === sealed) {
            return;
        }
        try {
            if (previous === null) {
                await secrets.remove(account);
            } else {
                await secrets.write(account, previous);
            }
        } catch (e) {
            console.error(`Failed to put keychain entry "${account}" back`, e);
        }
        reportProtectionError('secret_not_saved');
        throw new Error('Keychain entry was not stored');
    },

    open: async (value: string, key: string | undefined) => {
        if (!isV2EncryptedSecret(value)) {
            return value;
        }
        if (key === undefined) {
            throw new Error(AUTHORIZATION_REQUIRED);
        }
        try {
            return await decrypt(value, key);
        } catch (e) {
            reportProtectionError('secret_not_opened');
            throw e;
        }
    },

    setPassword: (password: string, secrets: StoredSecrets) =>
        inTurn(async () => {
            if (typeof password !== 'string' || !password) {
                throw new Error('Invalid password');
            }
            await recoverSealedKey(secrets);
            if (!isProtected()) {
                let key: string;
                try {
                    key = await createKey(password, secrets);
                } catch (e) {
                    reportProtectionError('key_not_saved');
                    throw e;
                }
                await sealStoredSecrets(key, secrets);
                // Lets the write that asked for the password go through.
                grantAuthorization(SETTINGS_SCOPE, key);
                return;
            }

            const key = takeAuthorization(SETTINGS_SCOPE)?.key;
            if (key === undefined) {
                throw new Error(AUTHORIZATION_REQUIRED);
            }
            // The record that the old password opens is replaced only by
            // one that is shown to open with the new password.
            try {
                await saveSealedKey(load(), await sealVerified(key, password), secrets);
            } catch (e) {
                reportProtectionError('key_not_saved');
                throw e;
            }
        }),

    /** The biometry check, made here, that a password reset needs first. */
    confirmPasswordResetWithBiometry: (reason: string, secrets: StoredSecrets) =>
        inTurn(async () => {
            resetCheckedUntil = 0;
            await recoverSealedKey(secrets);
            if (!canResetWithBiometry(load())) {
                throw new Error('Password reset is not available');
            }
            await systemPreferences.promptTouchID(String(reason));
            resetCheckedUntil = Date.now() + RESET_CHECK_TTL_MS;
        }),

    /**
     * Replaces a password set by an earlier version, shortly after the
     * biometry check above. The new password seals the secrets the same way
     * a first password does; once anything is sealed this is no longer
     * allowed.
     */
    resetPasswordWithBiometry: (password: string, secrets: StoredSecrets) =>
        inTurn(async () => {
            if (typeof password !== 'string' || !password) {
                throw new Error('Invalid password');
            }
            const checked = Date.now() < resetCheckedUntil;
            resetCheckedUntil = 0;
            if (!checked) {
                throw new Error(AUTHORIZATION_REQUIRED);
            }
            await recoverSealedKey(secrets);
            if (!canResetWithBiometry(load())) {
                throw new Error('Password reset is not available');
            }
            let key: string;
            try {
                key = await createKey(password, secrets);
            } catch (e) {
                reportProtectionError('key_not_saved');
                throw e;
            }
            await sealStoredSecrets(key, secrets);
            await restoreBiometryKey(key);
            grantAuthorization(SETTINGS_SCOPE, key);
        }),

    setBiometry: (enabled: boolean) =>
        inTurn(async () => {
            const key = keychainSettings.authorize(SETTINGS_SCOPE);
            const state = without(load(), 'biometryKey');
            if (enabled !== true) {
                save({ ...state, biometryEnabled: false });
                return;
            }
            if (key === undefined) {
                throw new Error(PASSWORD_REQUIRED);
            }
            save({
                ...state,
                biometryEnabled: true,
                biometryKey: await biometryKeyStore.seal(key)
            });
        }),

    /**
     * The settings hold the only way to open stored secrets, so they are
     * cleared only once none are left, e.g. right after signing out. While
     * any remain, or while the keychain cannot be listed, the settings and
     * the key copy stay as they are.
     */
    reset: (secrets: StoredSecrets) =>
        inTurn(async () => {
            await recoverSealedKey(secrets);
            let entries: { value: string }[];
            try {
                const listed = await secrets.list();
                if (listed.unreadable > 0) {
                    return;
                }
                entries = listed.entries;
            } catch (e) {
                console.error('Failed to list keychain entries', e);
                return;
            }
            const hasSealedEntries = entries.some(({ value }) => isV2EncryptedSecret(value));
            if (hasSealedEntries || (isProtected() && entries.length > 0)) {
                return;
            }
            try {
                await secrets.writeKeyCopy(null);
            } catch (e) {
                console.error('Failed to remove the sealed key copy', e);
            }
            store.set(STATE_KEY, {});
            authorizations = [];
            allEntriesSealed = false;
            sealingDeferred = false;
            keyCopyInLine = false;
        }),

    /** The results since the last call, handed over once for analytics. */
    takeReports: (): KeychainProtectionReport[] => takeProtectionReports()
};
