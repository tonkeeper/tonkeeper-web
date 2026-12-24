import type {
    WalletNotificationsService,
    WalletNotificationsWallets,
    WalletPushClick
} from '../AppSdk';
import { AppKey } from '../Keys';
import type { IStorage } from '../Storage';
import { createMultichainAuthorizedFetch } from './chainkit/multichainApiAuth';
import { multichainApiOrigin } from './multichainEndpoints';
import { WalletPush, isWalletPushExpired } from './walletPush';

/**
 * The Firebase web app of the backend's push project. FCM refuses tokens of another project,
 * so the web and the extension take theirs from this one. None of it is secret: it identifies
 * the project to the browser.
 */
export const FIREBASE_WEB_CONFIG = {
    apiKey: 'AIzaSyA19cl8qhEQK0t0I3LFf_R31uB1gBAo1Yc',
    authDomain: 'tonkeeper-3b1dc.firebaseapp.com',
    projectId: 'tonkeeper-3b1dc',
    storageBucket: 'tonkeeper-3b1dc.appspot.com',
    messagingSenderId: '695609596302',
    appId: '1:695609596302:web:f13bda6ee339625509acdf'
};

/** What the page and its push worker say to each other. */
export type WebPushWorkerMessage =
    | { type: 'wallet-push'; data: unknown }
    | { type: 'wallet-push-click'; click: WalletPushClick };

/**
 * A window the push worker opens gets the click by a one-time id in this query parameter. The
 * click itself waits in storage of the app's own origin, where no link from outside can put one.
 */
export const WEB_PUSH_CLICK_PARAM = 'push_click';

const CLICK_ID = /^[0-9a-f-]{36}$/;

/** The cache key of a click; `undefined` for an id that a push worker never makes. */
export const webPushClickKey = (id: string) =>
    CLICK_ID.test(id) ? `/wallet-push-click/${id}` : undefined;

const WALLET_ID = /^[a-z2-7]{36}$/;

export const parseWalletPushClick = (value: unknown): WalletPushClick | undefined => {
    const click = value as Partial<WalletPushClick> | null;
    if (!click || typeof click.pushId !== 'string' || click.pushId === '') return undefined;
    return {
        pushId: click.pushId.slice(0, 200),
        walletId:
            typeof click.walletId === 'string' && WALLET_ID.test(click.walletId)
                ? click.walletId
                : undefined,
        deeplink:
            typeof click.deeplink === 'string' && click.deeplink.startsWith('tonkeeper:')
                ? click.deeplink.slice(0, 2000)
                : undefined
    };
};

/**
 * Whether a push that reached an open page still needs a system notification. The page shows
 * events of the active wallet itself while the user looks at it; urgent ones are shown anyway,
 * as missing them costs money.
 */
export const shouldShowForegroundPush = (
    push: WalletPush,
    view: { focused: boolean; activeWalletId?: string },
    now: number
) => {
    if (isWalletPushExpired(push, now)) return false;
    if (!view.focused) return true;
    if (push.backgroundOnly) return false;
    return push.urgent || !push.walletId || push.walletId !== view.activeWalletId;
};

interface WebPushState {
    enabled: boolean;
    token?: string;
    /** What the backend was last told, so a sync calls it only on a change. */
    subscribed?: string;
}

export interface WebPushPlatform {
    /** Asks the user to allow notifications. Must start inside the click that turns them on. */
    requestPermission(): Promise<boolean>;
    permissionGranted(): Promise<boolean>;
    /** The FCM token of this browser, new or refreshed. */
    getToken(): Promise<string>;
    /** Drops the push subscription of this browser, so nothing more is delivered to it. */
    dropSubscription(): Promise<void>;
    /** The click that opened this window, if one did. Read once. */
    takeOpeningClick(): Promise<WalletPushClick | undefined>;
}

const FORGET_TIMEOUT_MS = 5000;

/**
 * Wallet notifications through Web Push. Turned on, the browser's FCM token is subscribed for
 * the wallets; turned off, the same subscription tells the backend to send nothing. The
 * subscription is renewed on every start, as the token can change between visits.
 */
export class WebPushNotifications implements WalletNotificationsService {
    private queue: Promise<unknown> = Promise.resolve();

    private renewedThisStart = false;

    private readonly clickHandlers = new Set<(click: WalletPushClick) => void>();

    private pendingClick: WalletPushClick | undefined;

    private openingClickTaken = false;

    activeWalletId: string | undefined;

    constructor(private readonly storage: IStorage, private readonly platform: WebPushPlatform) {}

    async isEnabled() {
        const state = await this.state();
        return state.enabled && (await this.platform.permissionGranted());
    }

    setEnabled(enabled: boolean, wallets: WalletNotificationsWallets) {
        // The permission prompt needs the user's click, so it is asked before any wait.
        const permission = enabled ? this.platform.requestPermission() : Promise.resolve(true);
        return this.serial(async () => {
            this.activeWalletId = wallets.activeWalletId;
            if (enabled) {
                if (!(await permission)) {
                    throw new Error('Notifications are not allowed');
                }
                const token = await this.platform.getToken();
                await this.subscribe(token, wallets, true);
                return;
            }
            const state = await this.state();
            if (state.token) {
                await this.subscribe(state.token, wallets, false);
            } else {
                await this.saveState({ enabled: false });
            }
        });
    }

    sync(wallets: WalletNotificationsWallets) {
        return this.serial(async () => {
            this.activeWalletId = wallets.activeWalletId;
            const state = await this.state();
            if (!state.token) return;
            if (wallets.walletIds.length === 0) {
                // Every wallet is gone: the device has nothing to be told about.
                await postPush('unsubscribe');
                await this.saveState({ enabled: false });
                return;
            }
            const enabled = state.enabled && (await this.platform.permissionGranted());
            const token = enabled ? await this.platform.getToken() : state.token;
            const key = subscriptionKey(token, wallets, enabled);
            if (this.renewedThisStart && key === state.subscribed) return;
            await this.subscribe(token, wallets, enabled);
            this.renewedThisStart = true;
        });
    }

    onClick(handler: (click: WalletPushClick) => void) {
        this.clickHandlers.add(handler);
        if (!this.openingClickTaken) {
            this.openingClickTaken = true;
            this.platform
                .takeOpeningClick()
                .then(click => click && this.deliverClick(click))
                .catch(e => console.warn('wallet push click not read', e));
        }
        const pending = this.pendingClick;
        if (pending) {
            this.pendingClick = undefined;
            handler(pending);
        }
        return () => {
            this.clickHandlers.delete(handler);
        };
    }

    async forget() {
        const done = this.serial(async () => {
            const state = await this.state();
            if (!state.token) return;
            // First, as it works offline: with no subscription the browser gets no pushes.
            await this.platform
                .dropSubscription()
                .catch(e => console.warn('push subscription not dropped', e));
            await postPush('unsubscribe');
            await this.saveState({ enabled: false });
        }).catch(e => console.warn('push unsubscribe failed', e));
        const timeout = new Promise<void>(resolve => {
            setTimeout(resolve, FORGET_TIMEOUT_MS);
        });
        await Promise.race([done, timeout]);
    }

    /** Hands a click to the handlers, or keeps it until one is set: the app may be locked. */
    deliverClick(click: WalletPushClick) {
        if (this.clickHandlers.size === 0) {
            this.pendingClick = click;
            return;
        }
        this.clickHandlers.forEach(handler => handler(click));
    }

    private async subscribe(token: string, wallets: WalletNotificationsWallets, enabled: boolean) {
        // An empty list subscribes every wallet bound to the device.
        if (wallets.walletIds.length === 0) {
            throw new Error('No wallets to subscribe');
        }
        await postPush('subscribe', {
            push_token: token,
            locale: wallets.locale,
            wallet_ids: wallets.walletIds,
            notification_settings: { all: enabled }
        });
        await this.saveState({
            enabled,
            token,
            subscribed: subscriptionKey(token, wallets, enabled)
        });
    }

    private async state(): Promise<WebPushState> {
        const stored = await this.storage.get<WebPushState>(AppKey.WEB_PUSH_STATE);
        return {
            enabled: stored?.enabled === true,
            token: typeof stored?.token === 'string' ? stored.token : undefined,
            subscribed: typeof stored?.subscribed === 'string' ? stored.subscribed : undefined
        };
    }

    private async saveState(state: WebPushState) {
        await this.storage.set<WebPushState>(AppKey.WEB_PUSH_STATE, state);
    }

    private serial<T>(task: () => Promise<T>): Promise<T> {
        const result = this.queue.then(task);
        this.queue = result.catch(() => undefined);
        return result;
    }
}

const subscriptionKey = (token: string, wallets: WalletNotificationsWallets, enabled: boolean) =>
    JSON.stringify({
        token,
        enabled,
        walletIds: [...wallets.walletIds].sort(),
        locale: wallets.locale
    });

const postPush = async (route: 'subscribe' | 'unsubscribe', body?: object) => {
    const response = await createMultichainAuthorizedFetch()(
        `${multichainApiOrigin()}/api/v2/wallets/push/${route}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body ?? {})
        }
    );
    if (!response.ok) {
        throw new Error(`push ${route}: ${response.status}`);
    }
};
