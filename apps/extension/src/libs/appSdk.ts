import { BaseApp, IAppSdk } from '@tonkeeper/core/dist/AppSdk';
import copyToClipboard from 'copy-to-clipboard';
import browser, { Manifest } from 'webextension-polyfill';
import { ExtensionStorage } from './storage';
import { checkForError } from './utils';
import { isValidUrlProtocol } from '@tonkeeper/core/dist/utils/common';
import { atom, mapAtom, ReadonlyAtom } from '@tonkeeper/core/dist/entries/atom';
import { AppRoute } from '@tonkeeper/uikit/dist/libs/routes';
import { addWalletMethod, AddWalletMethod } from '@tonkeeper/core/dist/entries/wallet';
import { customConfirm } from '@tonkeeper/uikit/dist/components/modals/CustomConfirmControlled';
import { createBrowserWebPush } from '@tonkeeper/core/dist/service/webPushBrowser';
import { takePushClick } from './pushClickStore';

export const extensionType: 'Chrome' | 'FireFox' | string | undefined =
    process.env.REACT_APP_EXTENSION_TYPE;

const NOTIFICATIONS = { permissions: ['notifications'] as Manifest.OptionalPermission[] };

/** The background service worker receives the pushes; Firefox's MV2 background page cannot. */
const isWalletPushSupported = () =>
    extensionType === 'Chrome' &&
    !!__FIREBASE_VAPID_KEY__ &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

const extensionWorker = async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
        throw new Error('Extension service worker is not registered');
    }
    return registration;
};

export class ExtensionAppSdk extends BaseApp implements IAppSdk {
    constructor() {
        super(new ExtensionStorage());
    }

    copyToClipboard = (value: string, notification?: string) => {
        copyToClipboard(value);
        this.topMessage(notification);
    };

    openPage = (url: string) => {
        return new Promise<void>((resolve, reject) => {
            if (!isValidUrlProtocol(url, this.authorizedOpenUrlProtocols)) {
                reject('Invalid url');
                return;
            }
            browser.tabs.create({ url }).then(_ => {
                const error = checkForError();
                if (error) {
                    return reject(error);
                }
                return resolve();
            });
        });
    };

    authorizedOpenUrlProtocols = ['http:', 'https:', 'tg:', 'mailto:', 'tonsign:'];

    disableScroll = () => null;

    enableScroll = () => null;

    getScrollbarWidth = () => 0;

    getKeyboardHeight = () => 0;

    isIOs = () => false;

    isStandalone = () => false;

    requestExtensionPermission = async () => {
        if (extensionType === 'FireFox') {
            await browser.permissions.request({ origins: ['<all_urls>'] });
        }
    };

    version = __APP_VERSION__;

    targetEnv = 'extension' as const;

    storeUrl = process.env.REACT_APP_STORE_URL;

    linksInterceptorAvailable = true;

    openInSeparateWindowAvailable = extensionType === 'Chrome';

    ledgerConnectionPage = LedgerConnectionPageManage.create();

    addWalletPage = new AddWalletPageManage();

    confirm = customConfirm;

    walletNotifications = isWalletPushSupported()
        ? createBrowserWebPush({
              storage: this.storage,
              vapidKey: __FIREBASE_VAPID_KEY__,
              icon: '/logo-128x128.png',
              registration: extensionWorker,
              // Optional, so that an update does not ask every user for a new permission.
              requestPermission: () => browser.permissions.request(NOTIFICATIONS),
              permissionGranted: () => browser.permissions.contains(NOTIFICATIONS),
              takeSavedClick: takePushClick
          })
        : undefined;
}

class AddWalletPageManage {
    public isInCustomPopup: boolean | undefined;

    private addWalletQuery = 'add_wallet';

    private get selectedMethod(): AddWalletMethod | null {
        const hash = window.location.hash;
        const urlParams = new URLSearchParams(hash.substring(1));
        const query = urlParams.get(this.addWalletQuery);
        if (query && addWalletMethod.includes(query as AddWalletMethod)) {
            return query as AddWalletMethod;
        }
        return null;
    }

    private get isOpenedAsSeparateTab(): boolean {
        return !!this.selectedMethod;
    }

    public getAutoMountMethod(): AddWalletMethod | null {
        return this.selectedMethod;
    }

    public async open(selectedMethod: AddWalletMethod) {
        if (this.isInCustomPopup || this.isOpenedAsSeparateTab) {
            return;
        }

        const tab = await browser.tabs.create({
            url: `index.html#?${this.addWalletQuery}=${selectedMethod}`,
            active: true
        });

        const tabWindow = await browser.windows.get(tab.windowId!);
        await browser.windows.update(tabWindow.id!, { focused: true });
        window.close();
    }

    public close() {
        if (this.isOpenedAsSeparateTab) {
            window.close();
        }
    }
}

class LedgerConnectionPageManage {
    private tabId = atom<number | undefined>(undefined);

    isOpened: ReadonlyAtom<boolean> = mapAtom(this.tabId, windowId => !!windowId);

    static create() {
        const hash = window.location.hash.slice(1).split('?')[0];
        if (hash !== AppRoute.connectLedger) {
            return new LedgerConnectionPageManage();
        }
        return undefined;
    }

    private constructor() {
        browser.tabs.onRemoved.addListener(this.handleTabClose);
    }

    private handleTabClose = async (closedTabId: number) => {
        if (closedTabId === this.tabId.value) {
            this.tabId.next(undefined);
            const popup = await browser.windows.getCurrent();
            await browser.windows.update(popup.id!, { focused: true });
        }
    };

    async open() {
        await this.close();
        const tab = await browser.tabs.create({
            url: `index.html#${AppRoute.connectLedger}`,
            active: true
        });

        this.tabId.next(tab.id);
        const tabWindow = await browser.windows.get(tab.windowId!);
        await browser.windows.update(tabWindow.id!, { focused: true });
    }

    async close() {
        try {
            if (this.tabId.value !== undefined) {
                await browser.tabs.remove(this.tabId.value);
                this.tabId.next(undefined);
            }
        } catch (e) {
            console.error(e);
        }
    }
}
