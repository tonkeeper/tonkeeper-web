/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { IStorage } from '../../Storage';
import { getExtensionOpenInWindow, setExtensionOpenInWindow } from '../extensionWindowModeService';

const memoryStorage = (): IStorage => {
    const data = new Map<string, unknown>();
    return {
        get: async <R>(key: string) => (data.has(key) ? (data.get(key) as R) : null),
        set: async <R>(key: string, value: R) => {
            data.set(key, value);
            return value;
        },
        delete: async <R>(key: string) => {
            data.delete(key);
            return null as R | null;
        },
        clear: async () => data.clear()
    } as unknown as IStorage;
};

describe('extensionWindowModeService', () => {
    it('is off when nothing is stored', async () => {
        expect(await getExtensionOpenInWindow(memoryStorage())).toBe(false);
    });

    it('returns the stored value', async () => {
        const storage = memoryStorage();
        await setExtensionOpenInWindow(storage, true);
        expect(await getExtensionOpenInWindow(storage)).toBe(true);
        await setExtensionOpenInWindow(storage, false);
        expect(await getExtensionOpenInWindow(storage)).toBe(false);
    });
});
