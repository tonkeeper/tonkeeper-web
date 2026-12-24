import { Buffer as BufferPolyfill } from 'buffer';
import { app } from 'electron';
import log from 'electron-log/main';
import { EventSource } from 'eventsource';
import { MainWindow } from './mainWindow';
import { mainStorage } from './storageService';
import {
    createBridgeEndpointFetcher,
    TonConnectSSE
} from '@tonkeeper/core/dist/service/tonConnect/ton-connect-sse';

globalThis.Buffer = BufferPolyfill;
globalThis.EventSource = EventSource;

export const tonConnectSSE = new TonConnectSSE({
    storage: mainStorage,
    listeners: {
        onDisconnect: params => MainWindow.mainWindow.webContents.send('disconnect', params),
        onRequest: params => MainWindow.sendWhenLoaded('tonConnectRequest', params)
    },
    bridgeEndpointFetcher: createBridgeEndpointFetcher({
        platform: 'desktop',
        build: __APP_VERSION__,
        onError: e => log.error(e)
    }),
    system: {
        log,
        refresh: () => MainWindow.mainWindow.webContents.send('refresh'),
        bringToFront: async () => {
            // The bridge can deliver a request before Electron is able to open a window.
            await app.whenReady();
            await MainWindow.bringToFront();
        }
    }
});
