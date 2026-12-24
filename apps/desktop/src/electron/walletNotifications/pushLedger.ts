import type { IStorage } from '@tonkeeper/core/dist/Storage';

const LEDGER_KEY = 'main_wallet_push_seen';
/** Longer than the channel history, so a recovered push is never taken for a new one. */
const KEEP_MS = 48 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

type Seen = Record<string, number>;

/** Push ids already handled, so a resend or a replay after a reconnect is shown once. */
export class PushLedger {
    private queue: Promise<unknown> = Promise.resolve();

    constructor(private readonly storage: IStorage) {}

    /** `true` the first time a push id is seen. */
    admit(pushId: string, now = Date.now()): Promise<boolean> {
        const result = this.queue.then(() => this.admitNow(pushId, now));
        this.queue = result.catch(() => undefined);
        return result;
    }

    private async admitNow(pushId: string, now: number) {
        const stored = (await this.storage.get<Seen>(LEDGER_KEY)) ?? {};
        if (typeof stored[pushId] === 'number') {
            return false;
        }
        const kept = Object.entries(stored)
            .filter(([, at]) => typeof at === 'number' && now - at < KEEP_MS)
            .sort(([, a], [, b]) => b - a)
            .slice(0, MAX_ENTRIES - 1);
        await this.storage.set<Seen>(LEDGER_KEY, {
            ...Object.fromEntries(kept),
            [pushId]: now
        });
        return true;
    }
}
