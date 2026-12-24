// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts

import { contextBridge, ipcRenderer } from 'electron';
import { Message } from './libs/message';
import { AccountConnection } from '@tonkeeper/core/dist/service/tonConnect/connectionService';
import { TonConnectRequestInbox } from '@tonkeeper/core/dist/service/tonConnect/requestInbox';
import { TonConnectAppRequestPayload } from '@tonkeeper/core/dist/entries/tonConnect';
import { atom, replaySubject, subject } from '@tonkeeper/core/dist/entries/atom';
import type { PendingUpdate } from './electron/pendingUpdate';

type TcRequest = { url: string; isColdStart: boolean };

const tcRequests$ = subject<TcRequest>();
let tcSubscribers = 0;
// A link that arrives while nothing listens (cold start, or a shell swap between the old
// subscription and the new one) waits here for the next subscriber, once.
let pendingTcRequest: TcRequest | null = null;
const tonConnectRequests = new TonConnectRequestInbox();
const tonConnectDisconnects$ = replaySubject<AccountConnection>('all');
const refreshes$ = replaySubject<void>('all');
const updateState$ = atom<PendingUpdate | null>(undefined);

type WalletPushClick = { pushId: string; walletId?: string; deeplink?: string };
const walletPushClicks$ = subject<WalletPushClick>();
let walletPushClickSubscribers = 0;
// A click that opened the window arrives before the app listens; it waits for the listener.
let pendingWalletPushClick: WalletPushClick | null = null;

ipcRenderer.on('tc', (_event, url: string, isColdStart?: boolean) => {
    const request = { url, isColdStart: isColdStart === true };
    if (tcSubscribers === 0) {
        pendingTcRequest = request;
        return;
    }
    tcRequests$.next(request);
});
ipcRenderer.on('tonConnectRequest', (_event, value: TonConnectAppRequestPayload) =>
    tonConnectRequests.push(value)
);
ipcRenderer.on('disconnect', (_event, value: AccountConnection) =>
    tonConnectDisconnects$.next(value)
);
ipcRenderer.on('refresh', () => refreshes$.next());
ipcRenderer.on('wallet-push-click', (_event, click: WalletPushClick) => {
    if (walletPushClickSubscribers === 0) {
        pendingWalletPushClick = click;
        return;
    }
    walletPushClicks$.next(click);
});
ipcRenderer.on('update-state', (_event, value: PendingUpdate | null) => updateState$.next(value));

contextBridge.exposeInMainWorld('backgroundApi', {
    platform: () => process.platform,
    arch: () => process.arch,
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    message: (message: Message) => ipcRenderer.invoke('message', message),
    onTonConnect: (callback: (url: string, isColdStart: boolean) => void): (() => void) => {
        tcSubscribers++;
        const unsubscribe = tcRequests$.subscribe(value => callback(value.url, value.isColdStart));
        if (pendingTcRequest) {
            const { url, isColdStart } = pendingTcRequest;
            pendingTcRequest = null;
            callback(url, isColdStart);
        }
        return () => {
            tcSubscribers--;
            unsubscribe();
        };
    },
    onTonConnectRequest: (callback: (value: TonConnectAppRequestPayload) => void): (() => void) => {
        return tonConnectRequests.subscribe(callback);
    },
    onTonConnectDisconnect: (callback: (value: AccountConnection) => void) => {
        tonConnectDisconnects$.subscribe(callback);
    },
    onRefresh: (callback: () => void) => {
        refreshes$.subscribe(callback);
    },
    onWalletPushClick: (callback: (click: WalletPushClick) => void): (() => void) => {
        walletPushClickSubscribers++;
        const unsubscribe = walletPushClicks$.subscribe(callback);
        if (pendingWalletPushClick) {
            const click = pendingWalletPushClick;
            pendingWalletPushClick = null;
            callback(click);
        }
        return () => {
            walletPushClickSubscribers--;
            unsubscribe();
        };
    },
    onUpdateState: (callback: (value: PendingUpdate | null) => void): (() => void) => {
        const unsubscribe = updateState$.subscribe(callback);
        if (updateState$.value !== undefined) {
            callback(updateState$.value);
        }
        return unsubscribe;
    }
});
