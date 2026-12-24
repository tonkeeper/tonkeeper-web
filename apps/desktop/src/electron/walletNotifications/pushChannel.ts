import { Centrifuge, PublicationContext, Subscription, SubscribedContext } from 'centrifuge';
import { createMultichainAuthorizedFetch } from '@tonkeeper/core/dist/service/chainkit/multichainApiAuth';
import { multichainApiOrigin } from '@tonkeeper/core/dist/service/multichainEndpoints';
import type { IStorage } from '@tonkeeper/core/dist/Storage';
import log from 'electron-log/main';
import { deviceSession, mainFetch, multichainRealtimeUrl } from '../deviceSession';

const POSITION_KEY = 'main_wallet_push_position';
/** The server keeps no more than this in a recovery; older missed pushes come from history. */
const HISTORY_LIMIT = 100;
const SESSION_RETRY_MIN_MS = 30_000;
const SESSION_RETRY_MAX_MS = 5 * 60_000;

interface StoredPosition {
    channel: string;
    offset: number;
    epoch: string;
}

const isStoredPosition = (value: unknown): value is StoredPosition => {
    const position = value as StoredPosition | null;
    return (
        !!position &&
        typeof position.channel === 'string' &&
        typeof position.offset === 'number' &&
        Number.isSafeInteger(position.offset) &&
        typeof position.epoch === 'string'
    );
};

const fetchConnectionToken = async (): Promise<string> => {
    const response = await createMultichainAuthorizedFetch(
        undefined,
        mainFetch
    )(`${multichainApiOrigin()}/api/v1/realtime/connection-token`);
    if (!response.ok) {
        throw new Error(`realtime connection token: ${response.status}`);
    }
    const body: { token?: unknown } = await response.json();
    if (typeof body.token !== 'string' || body.token === '') {
        throw new Error('realtime connection token: empty');
    }
    return body.token;
};

/**
 * The device's notification channel. Missed pushes come back on reconnect from the saved
 * stream position, or from the channel history when the server can no longer recover them.
 * Each push goes to `onPush` once its turn comes, in stream order.
 */
export class PushChannel {
    private client: Centrifuge | null = null;

    private running = false;

    /** Bumped on every start and stop, so a connect that was still waiting gives up. */
    private generation = 0;

    private epoch: string | undefined;

    /** The device whose channel this connection reads. */
    private deviceId: string | undefined;

    private processing: Promise<unknown> = Promise.resolve();

    private retryTimer: ReturnType<typeof setTimeout> | undefined;

    private retryDelay = SESSION_RETRY_MIN_MS;

    constructor(
        private readonly storage: IStorage,
        private readonly onPush: (data: unknown) => Promise<void>
    ) {}

    start() {
        if (this.running) return;
        this.running = true;
        void this.connect(++this.generation);
    }

    stop() {
        this.running = false;
        this.generation++;
        clearTimeout(this.retryTimer);
        this.client?.disconnect();
        this.client = null;
        this.epoch = undefined;
        this.deviceId = undefined;
    }

    /** Connects again from scratch, e.g. to another host or for a new device id. */
    restart() {
        if (!this.running) return;
        this.stop();
        this.start();
    }

    /** `true` while the channel reads another device than the session's current one. */
    readsOtherDevice(deviceId: string) {
        return this.running && this.deviceId !== undefined && this.deviceId !== deviceId;
    }

    /** After sleep the socket may look open while it is dead; start over at once. */
    reconnect() {
        if (!this.client) return;
        this.client.disconnect();
        this.client.connect();
    }

    private async connect(generation: number) {
        const info = await deviceSession.getSessionInfo();
        if (generation !== this.generation) return;
        if (!info) {
            this.retryLater(generation);
            return;
        }
        this.retryDelay = SESSION_RETRY_MIN_MS;

        this.deviceId = info.deviceId;
        const channel = `desktop:#${info.deviceId}`;
        const stored = await this.storage.get<unknown>(POSITION_KEY);
        if (generation !== this.generation) return;
        const since =
            isStoredPosition(stored) && stored.channel === channel
                ? { offset: stored.offset, epoch: stored.epoch }
                : undefined;

        const client = new Centrifuge(multichainRealtimeUrl(), {
            getToken: fetchConnectionToken,
            name: 'desktop',
            version: __APP_VERSION__,
            maxReconnectDelay: 60_000
        });
        client.on('error', ctx => log.warn('wallet push channel error', ctx.error?.message));

        const subscription = client.newSubscription(channel, { since });
        subscription.on('subscribed', ctx => this.onSubscribed(subscription, channel, ctx));
        subscription.on('publication', ctx => this.onPublication(channel, ctx));
        subscription.on('error', ctx =>
            log.warn('wallet push subscription error', ctx.error?.message)
        );
        subscription.subscribe();

        this.client = client;
        client.connect();
    }

    private retryLater(generation: number) {
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => void this.connect(generation), this.retryDelay);
        this.retryDelay = Math.min(this.retryDelay * 2, SESSION_RETRY_MAX_MS);
    }

    private onSubscribed(subscription: Subscription, channel: string, ctx: SubscribedContext) {
        this.epoch = ctx.streamPosition?.epoch;
        log.info('wallet push channel subscribed', {
            wasRecovering: ctx.wasRecovering,
            recovered: ctx.recovered
        });
        if (!ctx.wasRecovering) {
            const position = ctx.streamPosition;
            if (position) this.enqueue(() => this.savePosition(channel, position));
            return;
        }
        if (ctx.recovered) return;

        // Too much was missed, or the stream was reset: read what the history still holds.
        log.info('wallet push channel: recovery failed, reading history');
        this.enqueue(async () => {
            // The newest pushes are the ones still worth showing.
            const history = await subscription.history({ limit: HISTORY_LIMIT, reverse: true });
            for (const publication of [...history.publications].reverse()) {
                await this.handle(publication.data);
            }
            await this.savePosition(channel, { offset: history.offset, epoch: history.epoch });
        });
    }

    private onPublication(channel: string, ctx: PublicationContext) {
        this.enqueue(async () => {
            await this.handle(ctx.data);
            if (typeof ctx.offset === 'number' && this.epoch) {
                await this.savePosition(channel, { offset: ctx.offset, epoch: this.epoch });
            }
        });
    }

    private async handle(data: unknown) {
        try {
            await this.onPush(data);
        } catch (e) {
            log.warn('wallet push not shown', e);
        }
    }

    private enqueue(task: () => Promise<void>) {
        this.processing = this.processing
            .then(task)
            .catch(e => log.warn('wallet push channel task failed', e));
    }

    private async savePosition(channel: string, position: { offset: number; epoch: string }) {
        await this.storage.set<StoredPosition>(POSITION_KEY, { channel, ...position });
    }
}
