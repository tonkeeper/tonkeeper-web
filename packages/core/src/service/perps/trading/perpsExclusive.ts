const tails = new Map<string, Promise<unknown>>();

interface LockManagerLike {
    request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

const webLocks = (): LockManagerLike | undefined =>
    (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator?.locks;

/**
 * Runs `body` after every earlier call under the same name has finished. The
 * queue covers this page; where the browser has Web Locks the same name is
 * also held across tabs and windows of the origin, which share one storage.
 */
export const perpsExclusive = <T>(name: string, body: () => Promise<T>): Promise<T> => {
    const locks = webLocks();
    const run = () => (locks ? locks.request(`tonkeeper-perps:${name}`, body) : body());
    const result = (tails.get(name) ?? Promise.resolve()).then(run);
    tails.set(
        name,
        result.catch(() => undefined)
    );
    return result;
};
