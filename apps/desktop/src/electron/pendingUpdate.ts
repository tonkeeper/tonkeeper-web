import { app, autoUpdater, BrowserWindow } from 'electron';
import log from 'electron-log/main';

/**
 * `restart`: the platform updater has the new version on disk, and a restart installs it.
 * `download`: the platform has no updater, so the user gets the release page.
 */
export type PendingUpdate =
    | { kind: 'restart'; version: string }
    | { kind: 'download'; version: string; url: string };

export const UPDATE_STATE_CHANNEL = 'update-state';

const UNKNOWN_VERSION = 'unknown';

let pending: PendingUpdate | undefined;
let installRequested = false;

const isSameUpdate = (a: PendingUpdate, b: PendingUpdate) =>
    a.kind === b.kind &&
    a.version === b.version &&
    (a.kind !== 'download' || b.kind !== 'download' || a.url === b.url);

export const getPendingUpdate = (): PendingUpdate | null => pending ?? null;

const broadcast = () => {
    const update = getPendingUpdate();
    for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send(UPDATE_STATE_CHANNEL, update);
    }
};

export const setPendingUpdate = (update: PendingUpdate) => {
    // The updater checks on a timer and can report the same version again.
    if (pending && isSameUpdate(pending, update)) return;
    // A downloaded update is the stronger state: it installs without a visit to the release page.
    if (pending?.kind === 'restart' && update.kind === 'download') return;

    pending = update;
    log.info(`update pending: ${update.kind} ${update.version}`);
    broadcast();
};

/**
 * Restarts the app into the downloaded update. Returns false when no update is downloaded:
 * `quitAndInstall` before `update-downloaded` would only close the app.
 */
export const installPendingUpdate = (): boolean => {
    if (pending?.kind !== 'restart') return false;
    log.info(`update install: restart for ${pending.version}`);
    installRequested = true;
    // The restart closes the window, so the caller gets its answer first.
    setImmediate(() => autoUpdater.quitAndInstall());
    return true;
};

export const releaseVersion = (releaseName: unknown): string => {
    if (typeof releaseName !== 'string') return UNKNOWN_VERSION;
    return releaseName.trim().replace(/^v/, '') || UNKNOWN_VERSION;
};

/**
 * `stopUpdateChecks` ends the periodic checks once an update is downloaded. A check that runs
 * after the download makes the macOS updater drop the downloaded update: `quitAndInstall` then
 * fails with "No update available", and a later failed check can delete the downloaded files.
 */
export const watchDownloadedUpdates = (stopUpdateChecks: () => void) => {
    autoUpdater.on('update-downloaded', (_event, _releaseNotes, releaseName) => {
        stopUpdateChecks();
        setPendingUpdate({ kind: 'restart', version: releaseVersion(releaseName) });
    });

    // `quitAndInstall` closes every window before it reports a failure, which leaves the app
    // running with no window. A full quit lets the platform updater install the update on exit.
    autoUpdater.on('error', error => {
        if (!installRequested) return;
        log.warn('update install failed, quitting to install on exit', error);
        app.quit();
    });
};

export const _resetForTesting = () => {
    pending = undefined;
    installRequested = false;
};
