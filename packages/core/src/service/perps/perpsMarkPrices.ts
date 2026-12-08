import {
    HermesFrame,
    hermesEnvelope,
    hermesErrorCode,
    HermesSocketHub,
    hermesSocketHub,
    isHermesError
} from './hermesSocket';
import { isPerpsWireDecimal } from './perpsWireDecimal';

const SUBSCRIBE_CHANNEL = 'subscribeMarkPrices';
const UNSUBSCRIBE_CHANNEL = 'unsubscribeMarkPrices';
const PRICES_CHANNEL = 'markPrices';
/** The server sends at most one price per ticker this often. */
const COOLDOWN = 'PT2S';
const SUBSCRIBE_TIMEOUT_MS = 30_000;
const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

/** A refused ticker set leaves the accepted one delivering. */
const DECLINED_CODES = new Set(['invalid.request', 'not.found']);

export type PerpsMarkPrices = ReadonlyMap<string, string>;

/**
 * Live mark prices, keyed by ticker (`BTC/USD`) and given as decimal
 * strings. A connection holds one subscription and each subscribe replaces
 * its ticker set, so every watcher's tickers go out together.
 */
export class PerpsMarkPricesFeed {
    private readonly watchers = new Map<symbol, { tickers: string[]; onPrices: () => void }>();

    private readonly prices = new Map<string, string>();

    private readonly receivedAt = new Map<string, number>();

    private desired: string[] = [];

    private detach: (() => void) | undefined;

    private connected = false;

    private pending: { reqid: number; tickers: string[] } | undefined;

    private accepted: string[] | undefined;

    private subscribeTimer: ReturnType<typeof setTimeout> | undefined;

    private retryTimer: ReturnType<typeof setTimeout> | undefined;

    private retryMs = MIN_RETRY_MS;

    /** The channel is closed to this client; prices stay on the REST snapshots. */
    private rejected = false;

    constructor(private readonly hub: HermesSocketHub) {}

    /** The last price of each ticker, or nothing while none has come. */
    get latest(): PerpsMarkPrices {
        return this.prices;
    }

    /** When the last price of `ticker` came, in device milliseconds. */
    receivedAtMs(ticker: string): number | undefined {
        return this.receivedAt.get(ticker);
    }

    /** The last price of `ticker` that came at or after `notBeforeMs`. */
    priceSince(ticker: string, notBeforeMs: number): string | undefined {
        const at = this.receivedAt.get(ticker);
        return at !== undefined && at >= notBeforeMs ? this.prices.get(ticker) : undefined;
    }

    watch(tickers: string[], onPrices: () => void): () => void {
        const id = Symbol('watcher');
        this.watchers.set(id, { tickers, onPrices });
        this.updateDesired();
        return () => {
            this.watchers.delete(id);
            this.updateDesired();
        };
    }

    private updateDesired() {
        const desired = [...new Set([...this.watchers.values()].flatMap(w => w.tickers))].sort();
        if (this.rejected || desired.join() === this.desired.join()) return;
        this.desired = desired;
        if (desired.length === 0) {
            this.stop();
        } else if (!this.detach) {
            this.detach = this.hub.attach({
                onConnected: () => this.onConnected(),
                onFrame: frame => this.onFrame(frame),
                onDisconnected: () => this.reset()
            });
        } else if (this.connected && !this.pending) {
            this.subscribe();
        }
    }

    private stop() {
        if (this.accepted) {
            this.hub.send(reqid =>
                hermesEnvelope(UNSUBSCRIBE_CHANNEL, 'unsubscribeMarkPricesRequest', reqid)
            );
        }
        const detach = this.detach;
        this.detach = undefined;
        this.reset();
        detach?.();
    }

    private clearPrices() {
        if (this.prices.size === 0) return;
        this.prices.clear();
        this.receivedAt.clear();
        this.watchers.forEach(watcher => watcher.onPrices());
    }

    private reset() {
        this.clearPrices();
        this.connected = false;
        this.pending = undefined;
        this.accepted = undefined;
        clearTimeout(this.subscribeTimer);
        clearTimeout(this.retryTimer);
        this.retryMs = MIN_RETRY_MS;
    }

    private onConnected() {
        this.reset();
        this.connected = true;
        this.subscribe();
    }

    private subscribe() {
        const tickers = this.desired;
        if (tickers.length === 0 || this.pending) return;
        const reqid = this.hub.send(id =>
            hermesEnvelope(SUBSCRIBE_CHANNEL, 'subscribeMarkPricesRequest', id, {
                tickers,
                cooldown: COOLDOWN
            })
        );
        if (reqid === undefined) return;
        this.pending = { reqid, tickers };
        clearTimeout(this.subscribeTimer);
        this.subscribeTimer = setTimeout(() => {
            if (this.pending?.reqid !== reqid) return;
            this.pending = undefined;
            this.clearPrices();
            this.retryLater();
        }, SUBSCRIBE_TIMEOUT_MS);
    }

    private retryLater() {
        const delay = this.retryMs;
        this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => {
            if (this.connected && this.accepted?.join() !== this.desired.join()) {
                this.subscribe();
            }
        }, delay);
    }

    /** The pending subscribe, if `frame` answers it. */
    private answered(frame: HermesFrame) {
        const reqid = frame.message?.reqid;
        if (!this.pending || (reqid !== undefined && reqid !== this.pending.reqid)) {
            return undefined;
        }
        const pending = this.pending;
        this.pending = undefined;
        clearTimeout(this.subscribeTimer);
        return pending;
    }

    private onFrame(frame: HermesFrame) {
        if (!this.connected) return;

        if (frame.channel === PRICES_CHANNEL && frame.message?.name === 'markPricesMessage') {
            if (!this.accepted) return;
            const entries = frame.message.payload?.markPrices;
            if (!Array.isArray(entries)) return;
            for (const entry of entries as { ticker?: unknown; markPrice?: unknown }[]) {
                if (
                    typeof entry.ticker === 'string' &&
                    typeof entry.markPrice === 'string' &&
                    isPerpsWireDecimal(entry.markPrice)
                ) {
                    this.prices.set(entry.ticker, entry.markPrice);
                    this.receivedAt.set(entry.ticker, Date.now());
                }
            }
            this.watchers.forEach(watcher => watcher.onPrices());
            return;
        }

        if (frame.channel !== SUBSCRIBE_CHANNEL) return;
        const code = isHermesError(frame) ? hermesErrorCode(frame) : undefined;
        const subscribed =
            frame.message?.name === 'subscribeMarkPricesResponse' || code === 'already.subscribed';
        if (!subscribed && !isHermesError(frame)) return;

        const pending = this.answered(frame);
        if (!pending) return;
        if (subscribed) {
            this.hub.markHealthy();
            this.accepted = pending.tickers;
            this.retryMs = MIN_RETRY_MS;
            if (pending.tickers.join() !== this.desired.join()) this.subscribe();
        } else if (code === 'unauthorized') {
            this.rejected = true;
            this.stop();
        } else if (code !== undefined && DECLINED_CODES.has(code)) {
            if (pending.tickers.join() !== this.desired.join()) this.subscribe();
        } else {
            this.clearPrices();
            this.retryLater();
        }
    }
}

let sharedFeed: PerpsMarkPricesFeed | undefined;

export const perpsMarkPricesFeed = (): PerpsMarkPricesFeed => {
    sharedFeed ??= new PerpsMarkPricesFeed(hermesSocketHub());
    return sharedFeed;
};
