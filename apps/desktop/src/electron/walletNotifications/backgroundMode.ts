import { Menu, Tray, app, nativeImage } from 'electron';
import log from 'electron-log/main';
import path from 'path';
import { MainWindow } from '../mainWindow';
import { translation } from '../mainProcessLocale';
import { HIDDEN_ARG, setAutostart } from './autostart';

/**
 * Windows and Linux quit with their last window, which would close the notification channel.
 * While notifications are on, the app stays in the tray instead and starts with the session.
 * macOS keeps the app running after its windows close, so it needs neither.
 */
export const supportsBackgroundMode = process.platform === 'win32' || process.platform === 'linux';

export const launchedHidden = supportsBackgroundMode && process.argv.includes(HIDDEN_ARG);

let tray: Tray | null = null;
let active = false;

export const runsInBackground = () => active;

const resourcePath = (file: string) =>
    path.join(app.isPackaged ? process.resourcesPath : process.cwd(), 'public', file);

const openWindow = () => {
    MainWindow.bringToFront().catch(e => log.warn('window not opened from tray', e));
};

const showTray = () => {
    if (tray) return;
    const icon =
        process.platform === 'win32'
            ? nativeImage.createFromPath(resourcePath('icon.ico'))
            : nativeImage.createFromPath(resourcePath('icon.png')).resize({ width: 22 });
    tray = new Tray(icon);
    tray.setToolTip('Keeper');
    tray.setContextMenu(
        Menu.buildFromTemplate([
            { label: translation.open, click: openWindow },
            { type: 'separator' },
            { label: translation.desktop_legacy_app_running_quit_this, click: () => app.quit() }
        ])
    );
    tray.on('click', openWindow);
};

const hideTray = () => {
    tray?.destroy();
    tray = null;
};

/**
 * `changed`: the user switched notifications. Only then the autostart entry is written or
 * removed, so an entry the user deleted by hand does not come back on the next start.
 */
export const setBackgroundMode = (enabled: boolean, changed: boolean) => {
    if (!supportsBackgroundMode) return;
    active = enabled;
    if (changed) setAutostart(enabled);
    if (enabled) {
        showTray();
    } else {
        hideTray();
    }
};
