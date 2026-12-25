import { createMultichainAuthorizedFetch } from '@tonkeeper/core/dist/service/chainkit/multichainApiAuth';
import { multichainApiOrigin } from '@tonkeeper/core/dist/service/multichainEndpoints';
import {
    WalletPush,
    isWalletPushExpired,
    parseWalletPushPublication
} from '@tonkeeper/core/dist/service/walletPush';
import { Notification } from 'electron';
import log from 'electron-log/main';
import { deviceSession, mainFetch, onRealtimeUrlChange } from '../deviceSession';
import { MainWindow } from '../mainWindow';
import { translationFor } from '../mainProcessLocale';
import { mainStorage } from '../storageService';
import { PushChannel } from './pushChannel';
import { PushLedger } from './pushLedger';

const STATE_KEY = 'main_wallet_notifications';
const WALLET_ID = /^[a-z2-7]{36}$/;
const MAX_WALLETS = 200;
const DEFAULT_TITLE = 'Keeper';
const MAX_HELD_NOTIFICATIONS = 50;

export interface WalletNotificationsWallets {
    walletIds: string[];
    activeWalletId?: string;
    locale: string;
}

export interface WalletPushClick {
    pushId: string;
    walletId?: string;
    deeplink?: string;
}

interface StoredState {
    enabled: boolean;
    /** What the backend was last told, so a start or a sync only calls it on a change. */
    subscribed?: string;
}

const subscriptionKey = (deviceId: string, walletIds: string[], locale: string) =>
    JSON.stringify({ deviceId, walletIds: [...walletIds].sort(), locale });

const validWallets = (wallets: WalletNotificationsWallets): WalletNotificationsWallets => {
    if (!Array.isArray(wallets?.walletIds) || typeof wallets.locale !== 'string') {
        throw new Error('Invalid notification wallets');
    }
    const walletIds = [...new Set(wallets.walletIds)]
        .filter(id => typeof id === 'string' && WALLET_ID.test(id))
        .slice(0, MAX_WALLETS);
    const locale = wallets.locale.slice(0, 16);
    const activeWalletId =
        typeof wallets.activeWalletId === 'string' && WALLET_ID.test(wallets.activeWalletId)
            ? wallets.activeWalletId
            : undefined;
    return { walletIds, locale: locale.length >= 2 ? locale : 'en', activeWalletId };
};

const postPush = async (route: 'subscribe' | 'unsubscribe', body?: object) => {
    const response = await createMultichainAuthorizedFetch(undefined, mainFetch)(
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

/**
 * Wallet notifications of this install: the backend subscription, the device channel and the
 * system notifications it leads to. Runs in the main process, so it keeps working while the
 * window is closed.
 */
class WalletNotifications {
    private readonly ledger = new PushLedger(mainStorage);

    private readonly channel = new PushChannel(mainStorage, data => this.onPush(data));

    /** Shown notifications, held so a click still reaches its handler. */
    private readonly shown = new Set<Notification>();

    private activeWalletId: string | undefined;

    private syncing: Promise<unknown> = Promise.resolve();

    private clickHandler: (click: WalletPushClick) => void = () => undefined;

    /** `changed` is false for the state found at start, true for a switch by the user. */
    private enabledHandler: (enabled: boolean, changed: boolean) => void = () => undefined;

    constructor() {
        onRealtimeUrlChange(() => this.channel.restart());
    }

    /** Starts the channel when notifications are on. Answers whether they are. */
    async start() {
        const { enabled } = await this.state();
        this.enabledHandler(enabled, false);
        if (enabled) {
            this.channel.start();
        }
        return enabled;
    }

    onEnabledChange(handler: (enabled: boolean, changed: boolean) => void) {
        this.enabledHandler = handler;
    }

    onClick(handler: (click: WalletPushClick) => void) {
        this.clickHandler = handler;
    }

    reconnect() {
        this.channel.reconnect();
    }

    async isEnabled() {
        return (await this.state()).enabled;
    }

    /** Turns notifications on or off for the wallets given. Throws when the backend refuses. */
    setEnabled(enabled: boolean, wallets: WalletNotificationsWallets) {
        return this.serial(async () => {
            const valid = validWallets(wallets);
            this.activeWalletId = valid.activeWalletId;
            if (enabled) {
                const subscribed = await this.subscribe(valid);
                await this.saveState({ enabled: true, subscribed });
                this.channel.start();
                this.enabledHandler(true, true);
                this.confirmEnabled(valid.locale);
            } else {
                await postPush('unsubscribe');
                await this.stopAll();
            }
        });
    }

    /** Off without asking the backend to agree: the device itself is about to go. */
    turnOff() {
        return this.serial(async () => {
            if (!(await this.state()).enabled) return;
            await postPush('unsubscribe').catch(e => log.warn('push unsubscribe failed', e));
            await this.stopAll();
        });
    }

    private async stopAll() {
        await this.saveState({ enabled: false });
        this.channel.stop();
        this.enabledHandler(false, true);
    }

    /** Keeps the subscription in step with the wallets and the language of the app. */
    sync(wallets: WalletNotificationsWallets) {
        return this.serial(async () => {
            const valid = validWallets(wallets);
            this.activeWalletId = valid.activeWalletId;
            const state = await this.state();
            if (!state.enabled) return;
            const info = await deviceSession.getSessionInfo();
            if (!info) return;
            if (this.channel.readsOtherDevice(info.deviceId)) {
                this.channel.restart();
            }
            const key = subscriptionKey(info.deviceId, valid.walletIds, valid.locale);
            if (state.subscribed === key) return;
            try {
                await this.saveState({ enabled: true, subscribed: await this.subscribe(valid) });
            } catch (e) {
                log.warn('wallet push subscription not updated', e);
            }
        });
    }

    private async subscribe({ walletIds, locale }: WalletNotificationsWallets) {
        const info = await deviceSession.getSessionInfo();
        if (!info) {
            throw new Error('No device session');
        }
        // An empty list subscribes every wallet bound to the device, so no wallet means no
        // subscription at all.
        if (walletIds.length === 0) {
            await postPush('unsubscribe');
        } else {
            await postPush('subscribe', { locale, wallet_ids: walletIds });
        }
        return subscriptionKey(info.deviceId, walletIds, locale);
    }

    private async onPush(data: unknown) {
        const push = parseWalletPushPublication(data);
        if (!push) {
            log.warn('wallet push: unknown publication');
            return;
        }
        const decision = await this.decide(push);
        log.info('wallet push', { kind: push.kind, decision });
        if (decision === 'show') this.show(push);
    }

    private async decide(push: WalletPush) {
        if (isWalletPushExpired(push, Date.now())) return 'expired';
        if (!(await this.ledger.admit(push.pushId))) return 'seen';
        if (!this.shouldShow(push)) return 'window shows it';
        if (!Notification.isSupported()) return 'not supported';
        return 'show';
    }

    private shouldShow(push: WalletPush) {
        const focused = MainWindow.mainWindow?.isFocused() ?? false;
        if (!focused) return true;
        if (push.backgroundOnly) return false;
        // The window shows events of the active wallet itself; urgent ones still get a system
        // notification, as missing them costs money.
        return push.urgent || !push.walletId || push.walletId !== this.activeWalletId;
    }

    /**
     * macOS asks the user to allow notifications at the app's first one. Posting one as the
     * user turns them on puts that question here, not on a real push that would be lost to it.
     */
    private confirmEnabled(locale: string) {
        if (process.platform !== 'darwin' || !Notification.isSupported()) return;
        const strings = translationFor(locale);
        new Notification({
            title: strings.push_enabled_notification_title,
            body: strings.push_settings_trading_subtitle
        }).show();
    }

    private show(push: WalletPush) {
        const notification = new Notification({
            title: push.title || DEFAULT_TITLE,
            body: push.body,
            urgency: push.urgent ? 'critical' : 'normal'
        });
        const forget = () => this.shown.delete(notification);
        notification.on('click', () => {
            forget();
            log.info('wallet push click', { kind: push.kind, deeplink: push.deeplink });
            this.clickHandler({
                pushId: push.pushId,
                walletId: push.walletId,
                deeplink: push.deeplink
            });
        });
        notification.on('close', () => {
            // Windows also reports a close when the notification moves to its list, where it can
            // still be clicked.
            if (process.platform !== 'win32') forget();
        });
        notification.on('failed', (_, error) => log.warn('wallet push notification failed', error));
        if (this.shown.size >= MAX_HELD_NOTIFICATIONS) {
            this.shown.delete(this.shown.values().next().value);
        }
        this.shown.add(notification);
        notification.show();
    }

    private async state(): Promise<StoredState> {
        const stored = await mainStorage.get<StoredState>(STATE_KEY);
        return { enabled: stored?.enabled === true, subscribed: stored?.subscribed };
    }

    private saveState(state: StoredState) {
        return mainStorage.set<StoredState>(STATE_KEY, state);
    }

    private serial<T>(task: () => Promise<T>): Promise<T> {
        const result = this.syncing.then(task);
        this.syncing = result.catch(() => undefined);
        return result;
    }
}

export const walletNotifications = new WalletNotifications();
