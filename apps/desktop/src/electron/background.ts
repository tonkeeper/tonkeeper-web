import { shell, systemPreferences, app } from 'electron';
import keytar from 'keytar';
import { Message } from '../libs/message';
import { rendererStorage } from './storageService';
import { keychainSettings, StoredSecrets } from './keychainSettings';
import { cookieJar } from './cookie';
import { tonConnectSSE } from './sseEvetns';
import { getPendingUpdate, installPendingUpdate } from './pendingUpdate';
import { deviceSession, handleDeviceSessionCall, setMultichainEndpoints } from './deviceSession';
import { walletNotifications } from './walletNotifications/walletNotifications';
import { isValidUrlProtocol } from '@tonkeeper/core/dist/utils/common';
import * as electron from 'electron';
import BaseWindow = Electron.BaseWindow;

const service = 'tonkeeper.com';

export const authorizedOpenUrlProtocols = ['http:', 'https:', 'tg:', 'mailto:'];

const CHAIN_VALUE_PREFIX = 'chain::';

const isChainValueKey = (key: string) => key.startsWith(CHAIN_VALUE_PREFIX);

const SECRET_ACCOUNT_PREFIX = 'Wallet-';
const SEALED_KEY_ACCOUNT = 'Keychain-key';

const keychainAccount = (key: unknown) => {
    if (typeof key !== 'string' || key.length === 0) {
        throw new Error('Invalid keychain key');
    }
    return `${SECRET_ACCOUNT_PREFIX}${key}`;
};

const storedSecrets: StoredSecrets = {
    list: async () => {
        const credentials = await keytar.findCredentials(service);
        const entries = credentials
            .filter(
                ({ account }) =>
                    account.startsWith(SECRET_ACCOUNT_PREFIX) &&
                    !account.startsWith(keychainAccount(CHAIN_VALUE_PREFIX))
            )
            .map(({ account, password }) => ({ account, value: password }));
        // An item whose value was refused comes back with no account name,
        // so it cannot be told apart from a wallet secret.
        const unreadable = credentials.filter(({ account }) => account === '').length;
        return { entries, unreadable };
    },
    read: account => keytar.getPassword(service, account),
    remove: async account => {
        await keytar.deletePassword(service, account);
    },
    write: (account, value) => keytar.setPassword(service, account, value),
    readKeyCopy: () => keytar.getPassword(service, SEALED_KEY_ACCOUNT),
    writeKeyCopy: async sealedKey => {
        if (sealedKey === null) {
            await keytar.deletePassword(service, SEALED_KEY_ACCOUNT);
        } else {
            await keytar.setPassword(service, SEALED_KEY_ACCOUNT, sealedKey);
        }
    }
};

/**
 * Whether secrets wait for a password. Listing the keychain reads every
 * entry, so the answer is kept for the process and looked up again only
 * after the entries change.
 */
let secretsAwaitPassword: Promise<boolean> | undefined;

const hasSecretsAwaitingPassword = () => {
    secretsAwaitPassword ??= storedSecrets.list().then(
        ({ entries, unreadable }) => entries.length > 0 || unreadable > 0,
        () => false
    );
    return secretsAwaitPassword;
};

const forgetStoredSecretsState = () => {
    secretsAwaitPassword = undefined;
};

const clearKeychain = async () => {
    const credentials = await keytar.findCredentials(service);

    if (credentials.length === 0) {
        return;
    }

    let failures = 0;

    for (const { account } of credentials) {
        try {
            const deleted = await keytar.deletePassword(service, account);
            if (deleted) {
                console.info(`Deleted password for account "${account}": Success`);
            } else {
                failures = failures + 1;
                console.info(
                    `Failed to delete password for account "${account}": Password not found`
                );
            }
        } catch (error) {
            failures = failures + 1;
            console.error(`Failed to delete password for account "${account}": ${error.message}`);
        }
    }

    if (failures > 0) {
        throw new Error('Some passwords could not be deleted. Check logs for details.');
    }
};

// eslint-disable-next-line complexity
export const handleBackgroundMessage = async (
    window: BaseWindow,
    message: Message
): Promise<unknown> => {
    switch (message.king) {
        case 'storage-set':
            return rendererStorage.set(message.key, message.value);
        case 'storage-get':
            return rendererStorage.get(message.key);
        case 'storage-set-batch':
            return rendererStorage.setBatch(message.value);
        case 'storage-delete':
            return rendererStorage.delete(message.key);
        case 'storage-clear':
            // The app forgets every wallet: the device and its notifications go with them.
            await walletNotifications.turnOff();
            await deviceSession.forget();
            return rendererStorage.clear();
        case 'keychain-settings-get': {
            await keychainSettings.recover(storedSecrets);
            const security = keychainSettings.getSecurity();
            if (security.password) {
                return security;
            }
            // Entries can outlive their accounts, so the keychain itself
            // says whether anything is waiting for a password.
            return { ...security, encryptionPending: await hasSecretsAwaitingPassword() };
        }
        case 'keychain-settings-check-password':
            return keychainSettings.checkPassword(message.password, message.scope, storedSecrets);
        case 'keychain-settings-set-password':
            return keychainSettings.setPassword(message.password, storedSecrets);
        case 'keychain-settings-confirm-password-reset':
            return keychainSettings.confirmPasswordResetWithBiometry(message.reason, storedSecrets);
        case 'keychain-settings-reset-password-with-biometry':
            return keychainSettings.resetPasswordWithBiometry(message.password, storedSecrets);
        case 'keychain-settings-set-biometry':
            return keychainSettings.setBiometry(message.enabled);
        case 'keychain-settings-reset':
            forgetStoredSecretsState();
            return keychainSettings.reset(storedSecrets);
        case 'open-page':
            if (!isValidUrlProtocol(message.url, authorizedOpenUrlProtocols)) {
                console.error('Unacceptable url protocol', message.url);
                return;
            }

            return shell.openExternal(message.url);
        case 'set-keychain': {
            const account = keychainAccount(message.publicKey);
            if (typeof message.mnemonic !== 'string') {
                throw new Error('Invalid keychain value');
            }
            if (isChainValueKey(message.publicKey)) {
                return await keytar.setPassword(service, account, message.mnemonic);
            }
            const isNewEntry = (await keytar.getPassword(service, account)) === null;
            const key = keychainSettings.authorizeWrite(message.publicKey, isNewEntry);
            return await keychainSettings.storeSecret(
                account,
                message.mnemonic,
                key,
                storedSecrets
            );
        }
        case 'get-keychain': {
            const account = keychainAccount(message.publicKey);
            if (isChainValueKey(message.publicKey)) {
                return await keytar.getPassword(service, account);
            }
            const key = keychainSettings.authorize({ operation: 'get', key: message.publicKey });
            const stored = await keytar.getPassword(service, account);
            return stored === null ? null : await keychainSettings.open(stored, key);
        }
        case 'remove-keychain': {
            const account = keychainAccount(message.publicKey);
            if (!isChainValueKey(message.publicKey)) {
                keychainSettings.authorize({ operation: 'remove', key: message.publicKey });
            }
            forgetStoredSecretsState();
            const result = await keytar.deletePassword(service, account);
            console.info(`Deleted password for account "${message.publicKey}": Success`);
            return result;
        }
        case 'clear-keychain':
            keychainSettings.authorize({ operation: 'clear' });
            forgetStoredSecretsState();
            return clearKeychain();
        case 'reconnect':
            return await tonConnectSSE.reconnect();
        case 'ton-connect-send-disconnect':
            return await tonConnectSSE.sendDisconnect(message.connection);
        case 'can-prompt-touch-id':
            try {
                return (
                    keychainSettings.canUseBiometry() && !!systemPreferences?.canPromptTouchID?.()
                );
            } catch (e) {
                console.error(e);
                return false;
            }
        case 'prompt-touch-id':
            return keychainSettings.promptBiometry(message.reason, message.scope, storedSecrets);
        case 'get-preferred-system-languages':
            return app.getPreferredSystemLanguages();
        case 'clean-cookie': {
            return cookieJar.removeAllCookies();
        }
        case 'get-device-country': {
            const locale = app.getLocale();
            return locale.replaceAll('_', '-').split('-')[0] || null;
        }
        case 'show-confirm-dialog': {
            return electron.dialog.showMessageBoxSync(window, message.options);
        }
        case 'keychain-settings-take-reports':
            return keychainSettings.takeReports();
        case 'update-state-get':
            return getPendingUpdate();
        case 'update-install':
            return installPendingUpdate();
        case 'device-session':
            return handleDeviceSessionCall(message.call, message.expiredToken);
        case 'multichain-endpoints-set':
            return setMultichainEndpoints({ domain: message.domain, realtime: message.realtime });
        case 'wallet-notifications-get':
            return walletNotifications.isEnabled();
        case 'wallet-notifications-set':
            return walletNotifications.setEnabled(message.enabled === true, message.wallets);
        case 'wallet-notifications-sync':
            return walletNotifications.sync(message.wallets);
        default:
            throw new Error(`Unknown message: ${JSON.stringify(message)}`);
    }
};
