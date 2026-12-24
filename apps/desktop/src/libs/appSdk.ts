// eslint-disable-next-line max-classes-per-file
import {
    BaseApp,
    IAppSdk,
    BiometryService,
    CookieService,
    AppCountryInfo,
    ConfirmOptions,
    KeychainScope,
    WalletNotificationsService,
    WalletNotificationsWallets,
    WalletPushClick
} from '@tonkeeper/core/dist/AppSdk';
import copyToClipboard from 'copy-to-clipboard';
import { sendBackground } from './backgroudService';
import { DesktopStorage } from './storage';
import { KeychainDesktop } from './keychain';
import { DesktopUserIdentityService } from './userIdentity';
import { isValidUrlProtocol } from '@tonkeeper/core/dist/utils/common';

export class CookieDesktop implements CookieService {
    cleanUp = async () => {
        return sendBackground<void>({ king: 'clean-cookie' });
    };
}

export class BiometryServiceDesktop implements BiometryService {
    canPrompt = async () => {
        return sendBackground<boolean>({ king: 'can-prompt-touch-id' });
    };

    prompt = async (reason: (lang: string) => string, scope?: KeychainScope) => {
        const lagns = await sendBackground<string[]>({
            king: 'get-preferred-system-languages'
        });

        const lang = (lagns[0] || 'en').split('-')[0];
        await sendBackground<void>({
            king: 'prompt-touch-id',
            reason: reason(lang),
            scope
        });
    };
}

export class WalletNotificationsDesktop implements WalletNotificationsService {
    isEnabled() {
        return sendBackground<boolean>({ king: 'wallet-notifications-get' });
    }

    async setEnabled(enabled: boolean, wallets: WalletNotificationsWallets) {
        await sendBackground({ king: 'wallet-notifications-set', enabled, wallets });
    }

    async sync(wallets: WalletNotificationsWallets) {
        await sendBackground({ king: 'wallet-notifications-sync', wallets });
    }

    onClick(handler: (click: WalletPushClick) => void) {
        return window.backgroundApi.onWalletPushClick(handler);
    }
}

export class DesktopAppSdk extends BaseApp implements IAppSdk {
    cookie = new CookieDesktop();

    biometry = new BiometryServiceDesktop();

    keychain = new KeychainDesktop(this.biometry, this.storage);

    walletNotifications = new WalletNotificationsDesktop();

    userIdentity = new DesktopUserIdentityService(this.storage);

    constructor() {
        super(new DesktopStorage());
    }

    copyToClipboard = (value: string, notification?: string) => {
        copyToClipboard(value);

        this.topMessage(notification);
    };

    openPage = async (url: string) => {
        if (!isValidUrlProtocol(url, this.authorizedOpenUrlProtocols)) {
            console.error('Unacceptable url protocol', url);
            return;
        }

        return sendBackground<void>({ king: 'open-page', url });
    };

    async confirm(options: ConfirmOptions): Promise<boolean> {
        const cancelButton = options.cancelButtonTitle || 'Cancel';
        const okButton = options.okButtonTitle || 'OK';

        const clickedIndex = await sendBackground<number>({
            king: 'show-confirm-dialog',
            options: {
                message: options.message,
                type: options.type,
                buttons: [cancelButton, okButton],
                defaultId: options.defaultButton === 'cancel' ? 0 : 1,
                title: options.title,
                cancelId: 0
            }
        });
        return clickedIndex === 1;
    }

    authorizedOpenUrlProtocols = ['http:', 'https:', 'tg:', 'mailto:'];

    version = __APP_VERSION__;

    targetEnv = 'desktop' as const;

    reloadApp = () => {
        // eslint-disable-next-line no-self-assign
        window.location.href = window.location.href;
    };

    async getAppCountryInfo(): Promise<AppCountryInfo> {
        const deviceCountryCode: string = await sendBackground({ king: 'get-device-country' });
        return {
            deviceCountryCode,
            storeCountryCode: null
        };
    }
}
