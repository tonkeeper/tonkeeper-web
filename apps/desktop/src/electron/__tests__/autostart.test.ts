import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
    app: { isPackaged: true, setLoginItemSettings: vi.fn() }
}));
vi.mock('electron-log/main', () => ({
    default: { warn: vi.fn() }
}));
vi.mock('fs', () => ({
    existsSync: vi.fn(() => true),
    mkdirSync: vi.fn(),
    unlinkSync: vi.fn(),
    writeFileSync: vi.fn()
}));

import { app } from 'electron';
import { setAutostart } from '../walletNotifications/autostart';

const { platform, execPath } = process;

beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(process, 'platform', { value: 'win32' });
    process.execPath = '/Keeper/app-1.0.0/Tonkeeper.exe';
});

afterEach(() => {
    Object.defineProperty(process, 'platform', { value: platform });
    process.execPath = execPath;
});

describe('setAutostart on Windows', () => {
    it.each([true, false])('passes unquoted arguments, openAtLogin: %s', enabled => {
        setAutostart(enabled);

        expect(app.setLoginItemSettings).toHaveBeenCalledWith({
            openAtLogin: enabled,
            path: '/Keeper/Update.exe',
            args: ['--processStart', 'Tonkeeper.exe', '--process-start-args', '--hidden']
        });
    });
});
