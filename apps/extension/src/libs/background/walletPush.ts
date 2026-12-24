import type { WalletPushClick } from '@tonkeeper/core/dist/AppSdk';
import {
    WEB_PUSH_CLICK_PARAM,
    WebPushWorkerMessage,
    parseWalletPushClick,
    webPushClickKey
} from '@tonkeeper/core/dist/service/webPush';
import { savePushClick } from '../pushClickStore';
import { customPopupManager } from './custom-popup-manager';

interface WorkerClient {
    visibilityState: DocumentVisibilityState;
    postMessage(message: WebPushWorkerMessage): void;
    focus(): Promise<unknown>;
}

interface PushEventLike {
    data: { json(): unknown } | null;
    waitUntil(promise: Promise<unknown>): void;
}

interface NotificationClickEventLike {
    notification: { data: unknown; close(): void };
    waitUntil(promise: Promise<unknown>): void;
}

interface ExtensionWorkerScope {
    clients: {
        matchAll(options: { type: 'window'; includeUncontrolled: true }): Promise<WorkerClient[]>;
    };
    registration: ServiceWorkerRegistration;
    addEventListener(type: 'push', listener: (event: PushEventLike) => void): void;
    addEventListener(
        type: 'notificationclick',
        listener: (event: NotificationClickEventLike) => void
    ): void;
}

const ICON = '/logo-128x128.png';
const DEFAULT_TITLE = 'Keeper';

const text = (value: unknown, maxLength: number) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : undefined;

const appWindows = (scope: ExtensionWorkerScope) =>
    scope.clients.matchAll({ type: 'window', includeUncontrolled: true });

/**
 * FCM sends data-only messages. An open, visible extension page gets the push and decides
 * itself; with none, the worker shows every push, as Chrome requires for a push subscription.
 */
const onPush = async (scope: ExtensionWorkerScope, event: PushEventLike) => {
    let payload: unknown = null;
    try {
        payload = event.data ? event.data.json() : null;
    } catch {
        payload = null;
    }
    const data = (payload as { data?: Record<string, unknown> } | null)?.data;
    if (!data || typeof data !== 'object') return;

    const visible = (await appWindows(scope)).filter(c => c.visibilityState === 'visible');
    if (visible.length > 0) {
        visible.forEach(client => client.postMessage({ type: 'wallet-push', data }));
        return;
    }

    const pushId = text(data.push_id, 200);
    const title = text(data.title, 200);
    const body = text(data.body, 1000);
    if (!pushId || (!title && !body)) return;

    await scope.registration.showNotification(title ?? DEFAULT_TITLE, {
        body: body ?? '',
        tag: pushId,
        icon: ICON,
        requireInteraction: data.urgent === 'true',
        data: {
            pushId,
            walletId: text(data.wallet_id, 200),
            deeplink: text(data.deeplink, 2000)
        }
    });
};

/** Hands the click to an open extension page, or opens the popup window with it. */
const onClick = async (scope: ExtensionWorkerScope, click: WalletPushClick) => {
    const windows = await appWindows(scope);
    const target = windows.find(c => c.visibilityState === 'visible') ?? windows[0];
    if (target) {
        await target.focus().catch(() => undefined);
        target.postMessage({ type: 'wallet-push-click', click });
        return;
    }
    const id = crypto.randomUUID();
    await savePushClick(webPushClickKey(id)!, click);
    const url = `index.html?${WEB_PUSH_CLICK_PARAM}=${id}`;
    await customPopupManager.openPopup('programmatically', url);
};

export const listenWalletPushes = (scope: ExtensionWorkerScope) => {
    scope.addEventListener('push', event => {
        event.waitUntil(onPush(scope, event).catch(e => console.warn('wallet push not shown', e)));
    });
    scope.addEventListener('notificationclick', event => {
        event.notification.close();
        const click = parseWalletPushClick(event.notification.data);
        if (!click) return;
        event.waitUntil(
            onClick(scope, click).catch(e => console.warn('wallet push click not opened', e))
        );
    });
};
