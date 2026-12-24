interface SessionArea {
    get(key: string): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
    remove(key: string): Promise<void>;
}

/**
 * Chrome's session storage: in memory, open to the extension's pages and worker only. The
 * Cache API, which the site uses for this, refuses `chrome-extension:` addresses.
 */
const session = () =>
    (globalThis as unknown as { chrome: { storage: { session: SessionArea } } }).chrome.storage
        .session;

/** Saves a push click for the popup window the worker opens. */
export const savePushClick = (key: string, click: unknown) => session().set({ [key]: click });

export const takePushClick = async (key: string) => {
    const saved = (await session().get(key))[key];
    await session().remove(key);
    return saved;
};
