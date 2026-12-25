import { app } from 'electron';
import log from 'electron-log/main';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';

export const HIDDEN_ARG = '--hidden';
const LINUX_AUTOSTART_FILE = 'keeper-wallet.desktop';

const linuxAutostartPath = () =>
    path.join(
        process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
        'autostart',
        LINUX_AUTOSTART_FILE
    );

const quoted = (value: string) => `"${value.replace(/(["\\`$])/g, '\\$1')}"`;

const setLinuxAutostart = (enabled: boolean) => {
    const file = linuxAutostartPath();
    if (!enabled) {
        if (existsSync(file)) unlinkSync(file);
        return;
    }
    const executable = process.env.APPIMAGE || process.execPath;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
        file,
        [
            '[Desktop Entry]',
            'Type=Application',
            'Name=Keeper',
            `Exec=${quoted(executable)} ${HIDDEN_ARG}`,
            'X-GNOME-Autostart-enabled=true',
            ''
        ].join('\n')
    );
};

/** Squirrel replaces the app folder on update, so the login item starts the stable Update.exe. */
const setWindowsAutostart = (enabled: boolean) => {
    const exeName = path.basename(process.execPath);
    const updateExe = path.resolve(path.dirname(process.execPath), '..', 'Update.exe');
    // A build without the Squirrel installer (the zip) has no Update.exe to start through.
    if (enabled && !existsSync(updateExe)) return;
    app.setLoginItemSettings({
        openAtLogin: enabled,
        path: updateExe,
        // Electron quotes the arguments itself: quotes added here reach Update.exe as part of the name.
        args: ['--processStart', exeName, '--process-start-args', HIDDEN_ARG]
    });
};

export const setAutostart = (enabled: boolean) => {
    // A development build would register the bare Electron binary.
    if (!app.isPackaged) return;
    try {
        if (process.platform === 'win32') setWindowsAutostart(enabled);
        if (process.platform === 'linux') setLinuxAutostart(enabled);
    } catch (e) {
        log.warn('autostart not changed', e);
    }
};
