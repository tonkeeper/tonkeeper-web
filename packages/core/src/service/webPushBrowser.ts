import type { WalletPushClick } from '../AppSdk';
import type { IStorage } from '../Storage';
import { parseWalletPush } from './walletPush';
import {
    FIREBASE_WEB_CONFIG,
    WEB_PUSH_CLICK_PARAM,
    WebPushNotifications,
    WebPushWorkerMessage,
    parseWalletPushClick,
    shouldShowForegroundPush,
    webPushClickKey
} from './webPush';

export interface BrowserWebPushOptions {
    storage: IStorage;
    vapidKey: string;
    /** Notification icon, served by the page's origin. */
    icon: string;
    /** The service worker that receives the pushes and shows the notifications. */
    registration: () => Promise<ServiceWorkerRegistration>;
    /** Must start inside the click that turns notifications on. */
    requestPermission: () => Promise<boolean>;
    permissionGranted: () => Promise<boolean>;
    /** Reads and removes the click the worker saved under this key. */
    takeSavedClick: (key: string) => Promise<unknown>;
}

const fcmToken = async (vapidKey: string, registration: ServiceWorkerRegistration) => {
    const [{ getApps, initializeApp }, { getMessaging, getToken }] = await Promise.all([
        import('firebase/app'),
        import('firebase/messaging')
    ]);
    const app = getApps()[0] ?? initializeApp(FIREBASE_WEB_CONFIG);
    return getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
};

/** A click that opened a new window: its id is read from the address once and removed. */
const takeClickFromUrl = async (
    takeSavedClick: BrowserWebPushOptions['takeSavedClick']
): Promise<WalletPushClick | undefined> => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get(WEB_PUSH_CLICK_PARAM);
    if (id === null) return undefined;
    url.searchParams.delete(WEB_PUSH_CLICK_PARAM);
    window.history.replaceState(window.history.state, '', url.toString());
    const key = webPushClickKey(id);
    return key ? parseWalletPushClick(await takeSavedClick(key)) : undefined;
};

const workerMessages = (listener: (message: WebPushWorkerMessage) => void) => {
    navigator.serviceWorker.addEventListener('message', event => {
        const message = event.data as WebPushWorkerMessage | undefined;
        if (message && typeof message === 'object') listener(message);
    });
    navigator.serviceWorker.startMessages();
};

/**
 * Wallet notifications of a page with a push service worker: the site and the Chrome extension.
 * The worker hands pushes to a visible page, which decides itself whether the system shows them.
 */
export const createBrowserWebPush = (options: BrowserWebPushOptions) => {
    const service: WebPushNotifications = new WebPushNotifications(options.storage, {
        requestPermission: options.requestPermission,
        permissionGranted: options.permissionGranted,
        getToken: async () => fcmToken(options.vapidKey, await options.registration()),
        dropSubscription: async () => {
            const registration = await options.registration();
            await (await registration.pushManager.getSubscription())?.unsubscribe();
        },
        takeOpeningClick: () => takeClickFromUrl(options.takeSavedClick)
    });

    const seen = new Set<string>();
    // One listener for both kinds from the start: messages are not queued once it is set, and a
    // click can come while the app is still locked.
    workerMessages(message => {
        if (message.type === 'wallet-push-click') {
            const click = parseWalletPushClick(message.click);
            if (click) service.deliverClick(click);
            return;
        }
        if (message.type !== 'wallet-push') return;
        const push = parseWalletPush(message.data);
        if (!push || seen.has(push.pushId)) return;
        seen.add(push.pushId);
        const view = { focused: document.hasFocus(), activeWalletId: service.activeWalletId };
        if (!shouldShowForegroundPush(push, view, Date.now())) return;
        // Shown through the worker, so a click reaches its handler there like any other.
        options
            .registration()
            .then(registration =>
                registration.showNotification(push.title || 'Keeper', {
                    body: push.body,
                    tag: push.pushId,
                    icon: options.icon,
                    requireInteraction: push.urgent,
                    data: {
                        pushId: push.pushId,
                        walletId: push.walletId,
                        deeplink: push.deeplink
                    }
                })
            )
            .catch(e => console.warn('wallet push not shown', e));
    });

    return service;
};
