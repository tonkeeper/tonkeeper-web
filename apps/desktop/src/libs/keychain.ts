import {
    IKeychainService,
    BiometryService,
    KeychainScope,
    KeychainSecurity
} from '@tonkeeper/core/dist/AppSdk';
import { IStorage } from '@tonkeeper/core/dist/Storage';
import i18next from '../app/i18n';
import { sendBackground } from './backgroudService';
import { AUTHORIZATION_REQUIRED, PASSWORD_REQUIRED, passwordRetryDelay } from './keychainErrors';
import { requestKeychainPassword } from '@tonkeeper/uikit/dist/components/desktop/ProtectWalletModal';
import { promptDesktopPasswordController } from '@tonkeeper/uikit/dist/components/modals/PromptDesktopPassword';
import { BaseKeychainService } from '@tonkeeper/core/dist/base-keychain-service';
import { KeychainGetError } from '@tonkeeper/core/dist/errors/KeychainError';
import { subject } from '@tonkeeper/core/dist/entries/atom';
import type { KeychainProtectionReport } from '../electron/keychainReport';

interface ScopedBiometryService extends BiometryService {
    prompt: (reason: (lang: string) => string, scope?: KeychainScope) => Promise<void>;
}

export class KeychainDesktop extends BaseKeychainService implements IKeychainService {
    constructor(private biometryService: ScopedBiometryService, storage: IStorage) {
        super(storage);
    }

    private protectionReports: KeychainProtectionReport[] = [];

    /** Fires when `takeProtectionReports` has something new to give. */
    readonly protectionReported = subject<void>();

    /** The results the main process has reported since the last call; they wait here for analytics. */
    takeProtectionReports = (): KeychainProtectionReport[] => {
        const taken = this.protectionReports;
        this.protectionReports = [];
        return taken;
    };

    /** Any call that reaches the stored secrets can leave a result; it is picked up right after. */
    private collectProtectionReports = async () => {
        try {
            const reports = await sendBackground<KeychainProtectionReport[]>({
                king: 'keychain-settings-take-reports'
            });
            if (reports.length > 0) {
                // Bounded while no tracker takes them, e.g. before the first account.
                this.protectionReports = [...this.protectionReports, ...reports].slice(-20);
                this.protectionReported.next();
            }
        } catch (e) {
            console.error(e);
        }
    };

    setData = async (key: string, data: string) => {
        try {
            await this.withAuthorization({ operation: 'set', key }, () =>
                sendBackground<void>({ king: 'set-keychain', publicKey: key, mnemonic: data })
            );
            console.debug(`[KEYCHAIN] (success) SET key "Wallet-${key}"`);
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) SET key "Wallet-${key}"`, e);
            throw e;
        } finally {
            await this.collectProtectionReports();
        }
    };

    getData = async (key: string) => {
        await this.securityCheck(undefined, { operation: 'get', key });
        let value: string | null = null;
        try {
            value = await sendBackground<string | null>({ king: 'get-keychain', publicKey: key });
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) GET key "Wallet-${key}"`, e);
            throw new KeychainGetError();
        } finally {
            await this.collectProtectionReports();
        }

        if (value == null) {
            throw new KeychainGetError();
        }
        console.debug(`[KEYCHAIN] (success) GET key "Wallet-${key}"`);
        return value;
    };

    removeData = async (key: string) => {
        try {
            await this.withAuthorization({ operation: 'remove', key }, () =>
                sendBackground<void>({ king: 'remove-keychain', publicKey: key })
            );
            console.debug(`[KEYCHAIN] (success) DELETE key "Wallet-${key}"`);
        } catch (e) {
            console.error(`[KEYCHAIN] (ERROR) DELETE key "Wallet-${key}"`, e);
            throw e;
        }
    };

    clearStorage = async () => {
        try {
            await this.withAuthorization({ operation: 'clear' }, () =>
                sendBackground<void>({ king: 'clear-keychain' })
            );
            console.debug('[KEYCHAIN] (success) CLEAR all data');
        } catch (e) {
            console.error('[KEYCHAIN] (ERROR) CLEAR all data');
            throw e;
        }
        await this.resetPrefixIndex();
        await this.resetSecuritySettings();
    };

    override async resetSecuritySettings() {
        await this.withAuthorization({ operation: 'settings' }, () =>
            super.resetSecuritySettings()
        );
    }

    /**
     * The main process decides what an operation needs first: a password to
     * exist, a fresh check, or both in that order. A caller that just ran
     * `securityCheck()` for the same scope passes on the first try; anyone
     * else gets each missing step once here and the operation is repeated.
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
                const message = e instanceof Error ? e.message : String(e);
                if (!done.password && message.includes(PASSWORD_REQUIRED)) {
                    done.password = true;
                    await requestKeychainPassword();
                } else if (!done.check && message.includes(AUTHORIZATION_REQUIRED)) {
                    done.check = true;
                    await this.securityCheck(undefined, scope);
                } else {
                    throw e;
                }
            }
        }
    }

    protected override async loadSecurity() {
        return sendBackground<KeychainSecurity>({ king: 'keychain-settings-get' });
    }

    /**
     * After repeated wrong passwords the main process refuses checks for a
     * short while. Waiting it out here keeps a correct password entered
     * during that window from being shown as wrong.
     */
    protected override async verifyPassword(
        password: string,
        scope?: KeychainScope
    ): Promise<boolean> {
        try {
            const isValid = await sendBackground<boolean>({
                king: 'keychain-settings-check-password',
                password,
                scope
            });
            // A check can seal stored secrets and bring biometry back, both
            // of which the security state reports.
            if (isValid) {
                this.security.next(await this.loadSecurity());
                await this.collectProtectionReports();
            }
            return isValid;
        } catch (e) {
            const retryInMs = passwordRetryDelay(e);
            if (retryInMs === undefined) {
                throw e;
            }
            await new Promise(resolve => setTimeout(resolve, retryInMs));
            return this.verifyPassword(password, scope);
        }
    }

    confirmPasswordResetWithBiometry = async () => {
        await sendBackground<void>({
            king: 'keychain-settings-confirm-password-reset',
            reason: i18next.t('touch_id_reset_password')
        });
    };

    resetPasswordWithBiometry = async (password: string) => {
        try {
            await sendBackground<void>({
                king: 'keychain-settings-reset-password-with-biometry',
                password
            });
        } finally {
            this.security.next(await this.loadSecurity());
            await this.collectProtectionReports();
        }
    };

    protected override async storePassword(password: string) {
        try {
            await sendBackground<void>({ king: 'keychain-settings-set-password', password });
        } finally {
            await this.collectProtectionReports();
        }
    }

    protected override async storeBiometry(enabled: boolean) {
        await sendBackground<void>({ king: 'keychain-settings-set-biometry', enabled });
    }

    protected override async clearSecurity() {
        await sendBackground<void>({ king: 'keychain-settings-reset' });
    }

    protected override promptPassword(callback: (pin?: string) => Promise<boolean | undefined>) {
        promptDesktopPasswordController.open({
            afterClose: callback
        });
    }

    protected override async securityCheckTouchId(scope?: KeychainScope) {
        await this.biometryService?.prompt(
            lng => i18next.t('touch_id_unlock_wallet', { lng }),
            scope
        );
        // A biometry check repeats the sealing of stored secrets too.
        if (this.security.value?.encryptionPending) {
            this.security.next(await this.loadSecurity());
            await this.collectProtectionReports();
        }
    }

    protected override async setRawData(key: string, value: string) {
        await sendBackground<void>({ king: 'set-keychain', publicKey: key, mnemonic: value });
    }

    protected override async getRawData(key: string) {
        return (
            (await sendBackground<string | null>({ king: 'get-keychain', publicKey: key })) ?? null
        );
    }

    protected override async deleteRawData(key: string) {
        await sendBackground<void>({ king: 'remove-keychain', publicKey: key });
    }
}
