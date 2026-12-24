import type { IStorage } from '@tonkeeper/core/dist/Storage';
import { createBrowserWebPush } from '@tonkeeper/core/dist/service/webPushBrowser';

const WORKER_URL = '/push-sw.js';
/** A scope with no page in it: the worker shows notifications and never controls the app. */
const WORKER_SCOPE = '/push-sw/';
/** Where `push-sw.js` saves a click before it opens a window for it. */
const CLICK_CACHE = 'wallet-push-clicks';

const ACTIVATION_TIMEOUT_MS = 10_000;

/** `register` resolves while the worker still installs, and a push subscription needs it active. */
const whenActive = (registration: ServiceWorkerRegistration) =>
    new Promise<ServiceWorkerRegistration>((resolve, reject) => {
        const worker = registration.installing ?? registration.waiting;
        if (registration.active || !worker) {
            resolve(registration);
            return;
        }
        const finish = (settle: () => void) => {
            clearTimeout(timer);
            worker.removeEventListener('statechange', check);
            settle();
        };
        const check = () => {
            if (worker.state === 'activated') finish(() => resolve(registration));
            if (worker.state === 'redundant') {
                finish(() => reject(new Error('Push worker was not installed')));
            }
        };
        const timer = setTimeout(
            () => finish(() => reject(new Error('Push worker did not start'))),
            ACTIVATION_TIMEOUT_MS
        );
        worker.addEventListener('statechange', check);
    });

const takeCachedClick = async (key: string) => {
    if (!('caches' in window)) return undefined;
    const cache = await caches.open(CLICK_CACHE);
    const saved = await cache.match(key);
    if (!saved) return undefined;
    await cache.delete(key);
    return saved.json();
};

export const isWebPushSupported = () =>
    !!__FIREBASE_VAPID_KEY__ &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

export const createWebPushNotifications = (storage: IStorage) =>
    createBrowserWebPush({
        storage,
        vapidKey: __FIREBASE_VAPID_KEY__,
        icon: '/icon-192.png',
        registration: async () =>
            whenActive(await navigator.serviceWorker.register(WORKER_URL, { scope: WORKER_SCOPE })),
        requestPermission: async () => (await Notification.requestPermission()) === 'granted',
        permissionGranted: async () => Notification.permission === 'granted',
        takeSavedClick: takeCachedClick
    });
