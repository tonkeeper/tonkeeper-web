import { registerPlugin } from '@capacitor/core';
import { KeychainScope } from '@tonkeeper/core/dist/AppSdk';

export interface VaultStatus {
    /** A vault exists: secrets are sealed and every access needs a check. */
    protected: boolean;
    /** The vault has a biometry record that opens with the current enrollment. */
    biometry: boolean;
    entries: number;
    /** Secrets stored as plain text, waiting to be sealed by the next check. */
    pendingEntries: number;
}

/**
 * Error codes the native side rejects with. `ATTEMPTS_LOCKED` carries
 * `data.retryInMs`.
 */
export type SecureStorageErrorCode =
    | 'PASSWORD_NOT_SET'
    | 'PASSWORD_REQUIRED'
    | 'AUTHORIZATION_REQUIRED'
    | 'ATTEMPTS_LOCKED'
    | 'BIOMETRY_CANCELLED'
    | 'BIOMETRY_INVALIDATED'
    | 'VAULT_MISSING'
    | 'KEYCHAIN_ERROR'
    | 'VAULT_ERROR';

export interface SecureStoragePlugin {
    /** Values that are not secrets. Secret entries are refused here. */
    storeData(params: { id: string; data: string }): Promise<void>;
    getData(params: { id: string }): Promise<{ data: string }>;
    removeData(params: { id: string }): Promise<void>;
    /** Wipes every entry and the vault. */
    clearStorage(): Promise<void>;

    vaultStatus(): Promise<VaultStatus>;
    /**
     * Checks the PIN and allows `scope` once. Without a vault, `legacyHash`
     * is checked instead and a match creates the vault from the PIN.
     */
    unlock(params: {
        pin: string;
        scope?: KeychainScope;
        legacyHash?: string;
        biometry: boolean;
    }): Promise<{ valid: boolean; protected: boolean }>;
    unlockWithBiometry(params: { reason: string; scope?: KeychainScope }): Promise<void>;
    setPassword(params: { pin: string; biometry: boolean }): Promise<void>;
    setBiometry(params: { enabled: boolean }): Promise<void>;
    /** Removes the vault once no secret is left; `reset` says whether that is so. */
    resetVault(): Promise<{ reset: boolean }>;

    storeSecret(params: { key: string; value: string; requireVault: boolean }): Promise<void>;
    getSecret(params: { key: string }): Promise<{ value?: string }>;
    removeSecret(params: { key: string }): Promise<void>;
}

const WEB_PREFIX = '[TK_MOBILE_WEB_SECURE_STORAGE_IMPL]';
const WEB_PASSWORD_KEY = `${WEB_PREFIX}password`;
const WEB_SECRET_PREFIX = `${WEB_PREFIX}secret::`;

const webHash = async (pin: string) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const webSecretKeys = () =>
    Object.keys(localStorage).filter(key => key.startsWith(WEB_SECRET_PREFIX));

/** Browser stand-in for development only: nothing is sealed and no check is enforced. */
export const SecureStorage = registerPlugin<SecureStoragePlugin>('SecureStorage', {
    web: () => ({
        async storeData({ id, data }: { id: string; data: string }) {
            localStorage.setItem(WEB_PREFIX + id, data);
        },
        async getData({ id }: { id: string }) {
            return { data: localStorage.getItem(WEB_PREFIX + id)! };
        },
        async removeData({ id }: { id: string }) {
            localStorage.removeItem(WEB_PREFIX + id);
        },
        async clearStorage() {
            Object.keys(localStorage)
                .filter(key => key.startsWith(WEB_PREFIX))
                .forEach(key => localStorage.removeItem(key));
        },
        async vaultStatus() {
            return {
                protected: localStorage.getItem(WEB_PASSWORD_KEY) !== null,
                biometry: false,
                entries: webSecretKeys().length,
                pendingEntries: 0
            };
        },
        async unlock({ pin, legacyHash }: { pin: string; legacyHash?: string }) {
            const hash = await webHash(pin);
            const stored = localStorage.getItem(WEB_PASSWORD_KEY) ?? legacyHash;
            if (stored === undefined) {
                throw Object.assign(new Error('Password is not set'), {
                    code: 'PASSWORD_NOT_SET'
                });
            }
            const valid = stored === hash;
            if (valid) {
                localStorage.setItem(WEB_PASSWORD_KEY, hash);
            }
            return { valid, protected: localStorage.getItem(WEB_PASSWORD_KEY) !== null };
        },
        async unlockWithBiometry({ reason }: { reason: string }) {
            if (!confirm(reason)) {
                throw Object.assign(new Error('Cancelled'), { code: 'BIOMETRY_CANCELLED' });
            }
        },
        async setPassword({ pin }: { pin: string }) {
            localStorage.setItem(WEB_PASSWORD_KEY, await webHash(pin));
        },
        async setBiometry() {
            return;
        },
        async resetVault() {
            if (webSecretKeys().length > 0) {
                return { reset: false };
            }
            localStorage.removeItem(WEB_PASSWORD_KEY);
            return { reset: true };
        },
        async storeSecret({ key, value }: { key: string; value: string }) {
            localStorage.setItem(WEB_SECRET_PREFIX + key, value);
        },
        async getSecret({ key }: { key: string }) {
            return { value: localStorage.getItem(WEB_SECRET_PREFIX + key) ?? undefined };
        },
        async removeSecret({ key }: { key: string }) {
            localStorage.removeItem(WEB_SECRET_PREFIX + key);
        }
    })
});
