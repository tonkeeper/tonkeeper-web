/*
 * Wallet push worker. It only shows notifications: it has no fetch handler and its scope holds
 * no page, so it never serves or caches the app.
 *
 * FCM sends data-only messages. An open, visible page gets the push and decides itself; with
 * no such page the worker must show every push, or Chrome shows its own notice instead.
 * Safari takes the permission away for a push that shows nothing, even with the page open, so
 * there the worker shows every push itself.
 */

const DEFAULT_TITLE = 'Keeper';
const CLICK_PARAM = 'push_click';
// The page takes the click from here by the id in its address: a link cannot put one here.
const CLICK_CACHE = 'wallet-push-clicks';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', event => {
    event.waitUntil(onPush(event));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(onClick(event.notification.data));
});

const text = (value, maxLength) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : undefined;

const appWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

async function isApplePush() {
    try {
        const subscription = await self.registration.pushManager.getSubscription();
        return !!subscription && new URL(subscription.endpoint).hostname.endsWith('.apple.com');
    } catch (e) {
        return false;
    }
}

async function onPush(event) {
    let payload = null;
    try {
        payload = event.data ? event.data.json() : null;
    } catch (e) {
        payload = null;
    }
    const data = payload && typeof payload.data === 'object' ? payload.data : null;
    if (!data) return;

    const visible = (await appWindows()).filter(client => client.visibilityState === 'visible');
    if (visible.length > 0 && !(await isApplePush())) {
        visible.forEach(client => client.postMessage({ type: 'wallet-push', data }));
        return;
    }

    const pushId = text(data.push_id, 200);
    if (!pushId) return;
    const title = text(data.title, 200);
    const body = text(data.body, 1000);
    if (!title && !body) return;

    await self.registration.showNotification(title || DEFAULT_TITLE, {
        body: body || '',
        tag: pushId,
        icon: '/icon-192.png',
        requireInteraction: data.urgent === 'true',
        data: {
            pushId,
            walletId: text(data.wallet_id, 200),
            deeplink: text(data.deeplink, 2000)
        }
    });
}

async function onClick(click) {
    if (!click || typeof click.pushId !== 'string') return;
    const windows = await appWindows();
    const target = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (target) {
        await target.focus();
        target.postMessage({ type: 'wallet-push-click', click });
        return;
    }
    const id = self.crypto.randomUUID();
    const cache = await caches.open(CLICK_CACHE);
    await cache.put(`/wallet-push-click/${id}`, new Response(JSON.stringify(click)));
    const url = new URL('/', self.location.origin);
    url.searchParams.set(CLICK_PARAM, id);
    await self.clients.openWindow(url.href);
}
