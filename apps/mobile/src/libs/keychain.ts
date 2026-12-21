import { IKeychainService, KeychainScope, KeychainSecurity } from '@tonkeeper/core/dist/AppSdk';
import { SecureStorage } from './plugins';
import { promptMobileProPinController } from '@tonkeeper/uikit/dist/components/modals/PromptMobileProPin';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import i18next from '../app/i18n';
import { BaseKeychainService } from '@tonkeeper/core/dist/base-keychain-service';
import { CAPACITOR_APPLICATION_ID } from './aplication-id';
import { promptDesktopPasswordController } from '@tonkeeper/uikit/dist/components/modals/PromptDesktopPassword';
import { requestKeychainPassword } from '@tonkeeper/uikit/dist/components/desktop/ProtectWalletModal';
import { assertUnreachable } from '@tonkeeper/core/dist/utils/types';
import { KeychainGetError } from '@tonkeeper/core/dist/errors/KeychainError';
import { SecureStorageErrorCode } from './plugins/secure-storage-plugin';

/**
 * What earlier versions kept in Preferences. `passwordHash` is the unsalted
 * SHA-256 of the PIN; the native vault replaces it on the first PIN check.
 */
interface StoredSettings {
    passwordHash?: string;
    biometryEnabled?: boolean;
}

const SETTINGS_SCOPE: KeychainScope = { operation: 'settings' };

const PASSWORD_RESET_CONFIRMATION_TTL_MS = 5 * 60_000;

const errorCode = (e: unknown): SecureStorageErrorCode | undefined => {
    if (typeof e === 'object' && e !== null && 'code' in e) {
        return (e as { code?: SecureStorageErrorCode }).code;
    }
    return undefined;
};

const retryDelay = (e: unknown): number | undefined => {
    if (errorCode(e) !== 'ATTEMPTS_LOCKED') {
        return undefined;
    }
    const retryInMs = (e as { data?: { retryInMs?: unknown } }).data?.retryInMs;
    return typeof retryInMs === 'number' ? retryInMs : 1000;
};

/**
 * Wallet secrets live in the native vault (`SecretVault.swift`): sealed
 * with a key that needs the PIN together with the Secure Enclave, and
 * handed out only for an operation a fresh PIN or biometry check allowed.
 */
export class KeychainCapacitor extends BaseKeychainService implements IKeychainService {
    private passwordResetConfirmedAt: number | undefined;

    setData = async (key: string, value: string) => {
        try {
            await this.withAuthorization({ operation: 'set', key }, () =>
                SecureStorage.storeSecret({
                    key,
                    value,
                    // The tablet app, like desktop, stores secrets only behind a
                    // password. The phone app asks for its PIN right after the
                    // first wallet is stored, and the PIN seals it then.
                    requireVault: CAPACITOR_APPLICATION_ID === 'tablet'
                })
            );
            console.debug(`[KEYCHAIN] (success) SET key "Wallet-${key}"`);
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) SET key "Wallet-${key}"`, e);
            throw e;
        }
    };

    getData = async (key: string) => {
        await this.securityCheck(undefined, { operation: 'get', key });
        let value: string | undefined;
        try {
            ({ value } = await SecureStorage.getSecret({ key }));
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) GET key "Wallet-${key}"`, e);
            throw new KeychainGetError();
        }
        if (value === undefined) {
            throw new KeychainGetError();
        }
        console.debug(`[KEYCHAIN] (success) GET key "Wallet-${key}"`);
        return value;
    };

    removeData = async (key: string) => {
        try {
            await this.withAuthorization({ operation: 'remove', key }, () =>
                SecureStorage.removeSecret({ key })
            );
            console.debug(`[KEYCHAIN] (success) DELETE key "Wallet-${key}"`);
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) DELETE key "Wallet-${key}"`, e);
            throw e;
        }
    };

    /**
     * Needs no check: wiping reveals nothing, and it is how a user who forgot
     * the PIN starts over from the lock screen.
     */
    clearStorage = async () => {
        try {
            await SecureStorage.clearStorage();
            console.debug('[KEYCHAIN] (success) CLEAR all data');
        } catch (e) {
            console.error('[KEYCHAIN] (ERROR) CLEAR all data');
            throw e;
        }
        await this.resetPrefixIndex();
        await this.resetSecuritySettings();
    };

    /**
     * Before the vault exists, a password of an earlier version guards
     * secrets that biometry alone used to open. A user who relied on
     * biometry and forgot the password can replace it after a biometry
     * check: that opens nothing biometry did not open before.
     */
    confirmPasswordResetWithBiometry = async () => {
        if (!(await this.loadSecurity()).passwordResetWithBiometry) {
            throw new Error('Password reset with biometry is not available');
        }
        await SecureStorage.unlockWithBiometry({ reason: i18next.t('touch_id_reset_password') });
        this.passwordResetConfirmedAt = Date.now();
    };

    resetPasswordWithBiometry = async (password: string) => {
        const confirmedAt = this.passwordResetConfirmedAt;
        this.passwordResetConfirmedAt = undefined;
        try {
            if (
                confirmedAt === undefined ||
                Date.now() - confirmedAt > PASSWORD_RESET_CONFIRMATION_TTL_MS ||
                !(await this.loadSecurity()).passwordResetWithBiometry
            ) {
                throw new Error('Password reset needs a fresh biometry check');
            }
            await SecureStorage.setPassword({ pin: password, biometry: true });
            await this.dropLegacyPasswordHash();
        } finally {
            this.security.next(await this.loadSecurity());
        }
    };

    /**
     * The native side decides what an operation needs: a password to exist,
     * a fresh check, or both. Each missing step is asked for once and the
     * operation is repeated.
     */
    private async withAuthorization<T>(
        scope: KeychainScope,
        operation: () => Promise<T>
    ): Promise<T> {
        const done = { password: false, check: false };
        for (;;) {
            try {
                return await operation();
            } catch (e) {
                const code = errorCode(e);
                if (!done.password && code === 'PASSWORD_REQUIRED') {
                    done.password = true;
                    await requestKeychainPassword();
                } else if (!done.check && code === 'AUTHORIZATION_REQUIRED') {
                    done.check = true;
                    await this.securityCheck(undefined, scope);
                } else {
                    throw e;
                }
            }
        }
    }

    private async loadSettings(): Promise<StoredSettings> {
        return (await this.storage.get<StoredSettings>(AppKey.KEYCHAIN_SETTINGS)) ?? {};
    }

    private async saveSettings(settings: StoredSettings) {
        await this.storage.set(AppKey.KEYCHAIN_SETTINGS, settings);
    }

    private async dropLegacyPasswordHash() {
        const { passwordHash, ...rest } = await this.loadSettings();
        if (passwordHash !== undefined) {
            await this.saveSettings(rest);
        }
    }

    /**
     * Until the first PIN check creates the vault, secrets of earlier versions
     * are stored as they were. Biometry cannot stand in for that check, so it
     * reads as off until then.
     */
    protected override async loadSecurity(): Promise<KeychainSecurity> {
        const [status, settings] = await Promise.all([
            SecureStorage.vaultStatus(),
            this.loadSettings()
        ]);
        if (status.protected) {
            return {
                password: true,
                biometry: !!settings.biometryEnabled && status.biometry,
                encryptionPending: status.pendingEntries > 0
            };
        }
        const hasLegacyPassword = !!settings.passwordHash;
        return {
            password: hasLegacyPassword,
            biometry: false,
            encryptionPending: hasLegacyPassword || status.entries > 0,
            passwordResetWithBiometry: hasLegacyPassword && !!settings.biometryEnabled
        };
    }

    /**
     * After repeated wrong PINs the native side refuses checks for a while.
     * Waiting it out here keeps a right PIN entered then from reading as wrong.
     */
    protected override async verifyPassword(
        password: string,
        scope?: KeychainScope
    ): Promise<boolean> {
        const settings = await this.loadSettings();
        let result: { valid: boolean; protected: boolean };
        try {
            result = await SecureStorage.unlock({
                pin: password,
                scope,
                legacyHash: settings.passwordHash,
                biometry: !!settings.biometryEnabled
            });
        } catch (e) {
            const retryInMs = retryDelay(e);
            if (retryInMs === undefined) {
                throw e;
            }
            await new Promise(resolve => setTimeout(resolve, retryInMs));
            return this.verifyPassword(password, scope);
        }

        if (result.valid) {
            if (result.protected) {
                await this.dropLegacyPasswordHash();
            }
            this.security.next(await this.loadSecurity());
        }
        return result.valid;
    }

    protected override async storePassword(password: string) {
        const { biometryEnabled } = await this.loadSettings();
        await this.withAuthorization(SETTINGS_SCOPE, () =>
            SecureStorage.setPassword({ pin: password, biometry: !!biometryEnabled })
        );
        await this.dropLegacyPasswordHash();
    }

    /**
     * The choice is kept here; the native biometry record follows it as soon
     * as the master key is open, which for a vault that does not exist yet is
     * when the PIN creates it.
     */
    protected override async storeBiometry(enabled: boolean) {
        if (enabled) {
            await this.withAuthorization(SETTINGS_SCOPE, () =>
                SecureStorage.setBiometry({ enabled })
            );
        } else {
            await SecureStorage.setBiometry({ enabled });
        }
        await this.saveSettings({ ...(await this.loadSettings()), biometryEnabled: enabled });
    }

    /** Settings are cleared only once no secret is left that they unlock. */
    protected override async clearSecurity() {
        const { reset } = await SecureStorage.resetVault();
        if (reset) {
            await this.saveSettings({});
        }
    }

    protected override promptPassword(callback: (pin?: string) => Promise<boolean | undefined>) {
        if (CAPACITOR_APPLICATION_ID === 'mobile') {
            return promptMobileProPinController.open({
                afterClose: callback
            });
        }

        if (CAPACITOR_APPLICATION_ID === 'tablet') {
            return promptDesktopPasswordController.open({
                afterClose: callback
            });
        }

        assertUnreachable(CAPACITOR_APPLICATION_ID);
    }

    protected override async securityCheckTouchId(scope?: KeychainScope) {
        try {
            await SecureStorage.unlockWithBiometry({
                reason: i18next.t('touch_id_unlock_wallet'),
                scope
            });
        } catch (e) {
            if (errorCode(e) === 'BIOMETRY_INVALIDATED') {
                this.security.next(await this.loadSecurity());
            }
            throw e;
        }
        if (this.security.value?.encryptionPending) {
            this.security.next(await this.loadSecurity());
        }
    }

    protected override async setRawData(key: string, value: string) {
        await SecureStorage.storeData({ id: `Wallet-${key}`, data: value });
    }

    protected override async getRawData(key: string) {
        try {
            const { data } = await SecureStorage.getData({ id: `Wallet-${key}` });
            return data ?? null;
        } catch {
            return null;
        }
    }

    protected override async deleteRawData(key: string) {
        await SecureStorage.removeData({ id: `Wallet-${key}` });
    }
}
