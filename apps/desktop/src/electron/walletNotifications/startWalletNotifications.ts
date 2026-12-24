import { app, powerMonitor } from 'electron';
import log from 'electron-log/main';
import { loadMultichainEndpoints } from '../deviceSession';
import { MainWindow } from '../mainWindow';
import { WalletPushClick, walletNotifications } from './walletNotifications';
import { launchedHidden, setBackgroundMode } from './backgroundMode';
import { setAutostart } from './autostart';

const deliverClick = async (click: WalletPushClick) => {
    const window = await MainWindow.bringToFront();
    const contents = window.webContents;
    if (contents.isLoading()) {
        await new Promise<void>(resolve => contents.once('did-finish-load', () => resolve()));
    }
    contents.send('wallet-push-click', click);
};

export const startWalletNotifications = () => {
    walletNotifications.onClick(click =>
        deliverClick(click).catch(e => log.warn('wallet push click not delivered', e))
    );
    walletNotifications.onEnabledChange(setBackgroundMode);

    app.whenReady()
        .then(async () => {
            await loadMultichainEndpoints();
            const enabled = await walletNotifications.start();
            if (launchedHidden && !enabled) {
                // Started with the session for notifications that are off now: nothing to do.
                setAutostart(false);
                app.quit();
                return;
            }
            powerMonitor.on('resume', () => walletNotifications.reconnect());
        })
        .catch(e => log.error('wallet notifications did not start', e));
};
