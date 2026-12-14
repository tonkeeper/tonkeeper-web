import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
    app: { quit: vi.fn() },
    autoUpdater: { on: vi.fn(), quitAndInstall: vi.fn() },
    BrowserWindow: { getAllWindows: vi.fn(() => []) }
}));
vi.mock('electron-log/main', () => ({
    default: { warn: vi.fn(), info: vi.fn() }
}));

import { app, autoUpdater, BrowserWindow } from 'electron';
import {
    _resetForTesting,
    getPendingUpdate,
    installPendingUpdate,
    releaseVersion,
    setPendingUpdate,
    watchDownloadedUpdates
} from '../pendingUpdate';

const download = (version: string) =>
    ({ kind: 'download', version, url: `https://example.com/v${version}` } as const);
const restart = (version: string) => ({ kind: 'restart', version } as const);

const nextTick = () => new Promise(resolve => setImmediate(resolve));

function addWindow() {
    const win = { webContents: { send: vi.fn() } };
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([win] as never);
    return win;
}

beforeEach(() => {
    _resetForTesting();
    vi.clearAllMocks();
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([]);
});

describe('getPendingUpdate', () => {
    it('returns null when no update is pending', () => {
        expect(getPendingUpdate()).toBeNull();
    });

    it('returns the pending update for a renderer that starts later', () => {
        setPendingUpdate(restart('4.7.0'));
        expect(getPendingUpdate()).toEqual(restart('4.7.0'));
    });
});

describe('setPendingUpdate', () => {
    it('sends the state to every open window', () => {
        const win = addWindow();

        setPendingUpdate(download('4.7.0'));

        expect(win.webContents.send).toHaveBeenCalledWith('update-state', download('4.7.0'));
    });

    it('ignores a repeated report of the same update', () => {
        const win = addWindow();

        setPendingUpdate(restart('4.7.0'));
        setPendingUpdate(restart('4.7.0'));

        expect(win.webContents.send).toHaveBeenCalledTimes(1);
    });

    it('replaces the update when a later version arrives', () => {
        setPendingUpdate(restart('4.7.0'));
        setPendingUpdate(restart('4.8.0'));

        expect(getPendingUpdate()).toEqual(restart('4.8.0'));
    });

    it('keeps a downloaded update over a release page link', () => {
        setPendingUpdate(restart('4.7.0'));
        setPendingUpdate(download('4.7.0'));

        expect(getPendingUpdate()).toEqual(restart('4.7.0'));
    });
});

describe('installPendingUpdate', () => {
    it('does not restart when no update is pending', async () => {
        expect(installPendingUpdate()).toBe(false);
        await nextTick();

        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    });

    it('does not restart for an update that is not downloaded', async () => {
        setPendingUpdate(download('4.7.0'));

        expect(installPendingUpdate()).toBe(false);
        await nextTick();

        expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    });

    it('restarts into a downloaded update', async () => {
        setPendingUpdate(restart('4.7.0'));

        expect(installPendingUpdate()).toBe(true);
        await nextTick();

        expect(autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
    });
});

describe('watchDownloadedUpdates', () => {
    const listenerFor = (name: string) => {
        const call = vi.mocked(autoUpdater.on).mock.calls.find(([event]) => event === name);
        return call?.[1] as unknown as (...args: unknown[]) => void;
    };

    it('turns a downloaded update into a pending restart', () => {
        watchDownloadedUpdates(vi.fn());

        listenerFor('update-downloaded')({}, 'notes', 'v4.7.0');

        expect(getPendingUpdate()).toEqual(restart('4.7.0'));
    });

    it('stops the update checks when an update is downloaded', () => {
        const stopUpdateChecks = vi.fn();
        watchDownloadedUpdates(stopUpdateChecks);

        expect(stopUpdateChecks).not.toHaveBeenCalled();
        listenerFor('update-downloaded')({}, 'notes', 'v4.7.0');

        expect(stopUpdateChecks).toHaveBeenCalledTimes(1);
    });

    it('quits the app when the requested install fails', async () => {
        watchDownloadedUpdates(vi.fn());
        setPendingUpdate(restart('4.7.0'));
        installPendingUpdate();
        await nextTick();

        listenerFor('error')(new Error("No update available, can't quit and install"));

        expect(app.quit).toHaveBeenCalledTimes(1);
    });

    it('keeps the app open on an updater error with no install requested', () => {
        watchDownloadedUpdates(vi.fn());

        listenerFor('error')(new Error('network'));

        expect(app.quit).not.toHaveBeenCalled();
    });
});

describe('releaseVersion', () => {
    it('strips the leading v', () => {
        expect(releaseVersion('v4.7.0')).toBe('4.7.0');
        expect(releaseVersion('4.7.0')).toBe('4.7.0');
    });

    it('falls back when the updater gives no release name', () => {
        expect(releaseVersion(undefined)).toBe('unknown');
        expect(releaseVersion('  ')).toBe('unknown');
    });
});
