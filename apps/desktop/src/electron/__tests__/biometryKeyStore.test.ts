import { beforeEach, describe, expect, it, vi } from 'vitest';

const promptTouchID = vi.hoisted(() => vi.fn<(reason: string) => Promise<void>>());

vi.mock('electron', () => ({
    systemPreferences: { promptTouchID }
}));

const loadStore = async () => {
    vi.resetModules();
    const { biometryKeyStore } = await import('../biometryKeyStore');
    return biometryKeyStore;
};

describe('biometryKeyStore', () => {
    beforeEach(() => {
        promptTouchID.mockReset();
        promptTouchID.mockResolvedValue(undefined);
    });

    it('returns the key after the system prompt', async () => {
        const store = await loadStore();
        const sealed = await store.seal('key');

        expect(sealed).not.toContain('key');
        expect(store.canOpen(sealed)).toBe(true);
        expect(await store.open(sealed, 'reason')).toBe('key');
        expect(promptTouchID).toHaveBeenCalledWith('reason');
    });

    it('returns nothing when the prompt is refused', async () => {
        const store = await loadStore();
        const sealed = await store.seal('key');
        promptTouchID.mockRejectedValue(new Error('cancelled'));

        await expect(store.open(sealed, 'reason')).rejects.toThrow('cancelled');
    });

    it('opens nothing after a restart until the key is sealed again', async () => {
        const sealed = await (await loadStore()).seal('key');
        const restarted = await loadStore();

        expect(restarted.canOpen(sealed)).toBe(false);
        await expect(restarted.open(sealed, 'reason')).rejects.toThrow();
        expect(promptTouchID).not.toHaveBeenCalled();

        await restarted.seal('key');
        expect(restarted.canOpen(sealed)).toBe(true);
    });
});
