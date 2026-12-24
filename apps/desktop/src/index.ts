import { delay, hideSensitiveData } from '@tonkeeper/core/dist/utils/common';
import { BrowserWindow, app, powerMonitor } from 'electron';
import log from 'electron-log/main';
import { updateElectronApp } from 'update-electron-app';
import { startKeeperBundleMove } from './electron/keeperBundle';
import { settleLegacyAppCopies } from './electron/legacyAppCopy';
import { handleSquirrelEvent } from './electron/squirrelEvents';
import { MainWindow } from './electron/mainWindow';
import { watchDownloadedUpdates } from './electron/pendingUpdate';
import { startUpdateCheck } from './electron/updateCheck';
import {
    setDefaultProtocolClient,
    setProtocolHandlerOSX,
    setProtocolHandlerWindowsLinux
} from './electron/protocol';
import { tonConnectSSE } from './electron/sseEvetns';
import { startWalletNotifications } from './electron/walletNotifications/startWalletNotifications';
import { runsInBackground } from './electron/walletNotifications/backgroundMode';

// Compatibility-sensitive: Electron derives its default userData directory from
// this internal name. User-facing branding is applied in menus and page metadata.
app.setName('Tonkeeper Pro');

log.initialize({ preload: true });
log.info('Application start-up');
log.hooks.push((message, _, transportName) => {
    if (transportName !== 'file') return message;

    const joined = message.data.join().toLowerCase();

    const modified = hideSensitiveData(joined);

    if (modified !== joined) {
        return false;
    }

    return message;
});

if (startKeeperBundleMove()) {
    log.info('moving the app to Keeper.app');
    app.exit(0);
}

if (handleSquirrelEvent()) {
    app.quit();
}

const onUnLock = () => {
    log.info('unlock-screen');
    tonConnectSSE.reconnect();
};

if (process.platform !== 'linux') {
    powerMonitor.on('unlock-screen', onUnLock);
}

app.on('before-quit', async e => {
    e.preventDefault();
    tonConnectSSE.destroy();
    if (process.platform !== 'linux') {
        powerMonitor.off('unlock-screen', onUnLock);
    }

    await delay(100);
    app.exit();
});

setDefaultProtocolClient();

switch (process.platform) {
    case 'darwin':
        setProtocolHandlerOSX();
        app.whenReady()
            .then(settleLegacyAppCopies)
            .catch(e => log.error('legacy app copy check failed', e));
        break;
    case 'linux':
    case 'win32':
        setProtocolHandlerWindowsLinux();
        break;
    default:
        throw new Error('Process platform is undefined');
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
// app.on('ready', createWindow);

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !runsInBackground()) {
        app.quit();
    }
});

app.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
        MainWindow.openMainWindow();
    }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.

if (process.platform !== 'linux') {
    // The app shows its own restart prompt for a downloaded update.
    const { stopUpdates } = updateElectronApp({ logger: log, notifyUser: false });
    watchDownloadedUpdates(stopUpdates);
}

startUpdateCheck();
startWalletNotifications();
