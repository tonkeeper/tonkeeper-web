import { getMultichainAuthSession } from '../chainkit/multichainApiAuth';
import { multichainServicesOrigin } from '../multichainEndpoints';

/**
 * Hermes, the realtime feed behind the perps screens. One socket serves
 * every feed: it logs in with the device JWT, pings to stay open, logs in
 * again on a fresh socket before the JWT lapses, and reconnects with
 * backoff while anything listens.
 */

export interface HermesFrame {
    channel?: string;
    message?: {
        name?: string;
        reqid?: number;
        payload?: Record<string, unknown>;
    };
}

export interface HermesListener {
    onConnected(): void;
    onFrame(frame: HermesFrame): void;
    onDisconnected(): void;
}

export const hermesEnvelope = (
    channel: string,
    name: string,
    reqid: number,
    payload?: Record<string, unknown>
) => ({ channel, message: { name, reqid, ...(payload && { payload }) } });

export const isHermesError = (frame: HermesFrame) =>
    frame.message?.name === 'errorResponse' || frame.message?.name === 'errorMessage';

export const hermesErrorCode = (frame: HermesFrame): string | undefined => {
    const code = frame.message?.payload?.code;
    return typeof code === 'string' ? code : undefined;
};

const PING_INTERVAL_MS = 120_000;
const LOGIN_TIMEOUT_MS = 30_000;
const TOKEN_REFRESH_LEAD_MS = 120_000;
/** A short-lived token renews no faster than this, so it cannot drive a tight reconnect loop. */
const MIN_TOKEN_RENEW_DELAY_MS = 30_000;
const MAX_TIMER_MS = 2 ** 31 - 1;
const MIN_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

const hermesUrl = () => {
    const url = new URL('/hermes/public-api/v1/ws', multichainServicesOrigin());
    url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:';
    return url.toString();
};

const parseFrame = (data: unknown): HermesFrame | undefined => {
    if (typeof data !== 'string') return undefined;
    try {
        const frame: unknown = JSON.parse(data);
        return frame && typeof frame === 'object' ? (frame as HermesFrame) : undefined;
    } catch {
        return undefined;
    }
};

export class HermesSocketHub {
    private readonly listeners = new Set<HermesListener>();

    private socket: WebSocket | null = null;

    /** The socket is logged in. */
    private online = false;

    private connecting = false;

    /** Bumped on every connect and on close, so callbacks of a dropped socket do nothing. */
    private generation = 0;

    private reqid = 0;

    private backoffMs = MIN_BACKOFF_MS;

    private healthy = false;

    private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    /** A token the server refused or that is about to lapse; the next login refreshes it. */
    private staleToken: string | undefined;

    constructor(
        private readonly createSocket: (url: string) => WebSocket = url => new WebSocket(url)
    ) {}

    attach(listener: HermesListener): () => void {
        this.listeners.add(listener);
        if (this.online) {
            listener.onConnected();
        } else if (!this.connecting) {
            clearTimeout(this.reconnectTimer);
            void this.connect();
        }
        return () => {
            this.listeners.delete(listener);
            if (this.listeners.size === 0) {
                this.close();
            }
        };
    }

    /** Sends what `build` makes for a fresh request id. `undefined` while offline. */
    send(build: (reqid: number) => object): number | undefined {
        const socket = this.socket;
        if (!socket || !this.online) return undefined;
        const reqid = ++this.reqid;
        try {
            socket.send(JSON.stringify(build(reqid)));
        } catch (e) {
            console.warn('hermes send failed', e);
            socket.close();
            return undefined;
        }
        return reqid;
    }

    /** A feed got what it asked for, so the next drop reconnects without the built-up delay. */
    markHealthy() {
        this.healthy = true;
    }

    private close() {
        this.generation++;
        clearTimeout(this.reconnectTimer);
        this.connecting = false;
        this.socket?.close();
        this.socket = null;
        this.online = false;
        this.backoffMs = MIN_BACKOFF_MS;
    }

    private async credentials() {
        const session = getMultichainAuthSession();
        if (!session) return null;
        if (this.staleToken) {
            await session.refreshToken(this.staleToken);
            this.staleToken = undefined;
        }
        const info = await session.getSessionInfo();
        if (info && info.expiresAt - Date.now() < TOKEN_REFRESH_LEAD_MS) {
            await session.refreshToken(info.accessToken);
            return session.getSessionInfo();
        }
        return info;
    }

    private scheduleReconnect() {
        if (this.listeners.size === 0) return;
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => void this.connect(), this.backoffMs);
        this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
    }

    private async connect() {
        const generation = ++this.generation;
        this.connecting = true;
        const credentials = await this.credentials().catch(() => null);
        if (generation !== this.generation) return;
        if (!credentials) {
            console.warn('hermes: no device session');
            this.connecting = false;
            this.scheduleReconnect();
            return;
        }

        let ws: WebSocket;
        try {
            ws = this.createSocket(hermesUrl());
        } catch (e) {
            console.warn('hermes connect failed', e);
            this.connecting = false;
            this.scheduleReconnect();
            return;
        }
        this.socket = ws;

        const token = credentials.accessToken;
        const loginReqid = ++this.reqid;
        let loggedIn = false;
        let renewing = false;
        const timers: ReturnType<typeof setTimeout>[] = [];
        let pingTimer: ReturnType<typeof setInterval> | undefined;

        timers.push(setTimeout(() => ws.close(), LOGIN_TIMEOUT_MS));

        ws.onopen = () => {
            ws.send(JSON.stringify(hermesEnvelope('login', 'loginRequest', loginReqid, { token })));
        };

        ws.onmessage = event => {
            if (generation !== this.generation) return;
            const frame = parseFrame(event.data);
            if (!frame) return;
            if (loggedIn) {
                if (isHermesError(frame)) {
                    console.warn('hermes error', frame.channel, hermesErrorCode(frame));
                }
                this.listeners.forEach(listener => listener.onFrame(frame));
                return;
            }
            if (frame.message?.reqid !== loginReqid) return;
            const code = hermesErrorCode(frame);
            if (frame.message.name !== 'loginResponse' && code !== 'already.authenticated') {
                console.warn('hermes login failed', frame.message.name, code);
                if (code === 'invalid.credentials') {
                    this.staleToken = token;
                }
                ws.close();
                return;
            }

            loggedIn = true;
            timers.forEach(clearTimeout);
            this.online = true;
            this.connecting = false;
            this.healthy = false;
            pingTimer = setInterval(() => {
                this.send(reqid => hermesEnvelope('ping', 'ping', reqid));
            }, PING_INTERVAL_MS);
            timers.push(
                setTimeout(() => {
                    renewing = true;
                    this.staleToken = token;
                    ws.close();
                }, Math.min(Math.max(credentials.expiresAt - Date.now() - TOKEN_REFRESH_LEAD_MS, MIN_TOKEN_RENEW_DELAY_MS), MAX_TIMER_MS))
            );
            this.listeners.forEach(listener => listener.onConnected());
        };

        ws.onclose = () => {
            timers.forEach(clearTimeout);
            clearInterval(pingTimer);
            if (generation !== this.generation) return;
            this.socket = null;
            this.online = false;
            this.connecting = false;
            if (renewing) {
                this.backoffMs = MIN_BACKOFF_MS;
                void this.connect();
                return;
            }
            if (loggedIn) {
                this.listeners.forEach(listener => listener.onDisconnected());
            }
            if (this.healthy) {
                this.backoffMs = MIN_BACKOFF_MS;
            }
            this.scheduleReconnect();
        };
    }
}

let sharedHub: HermesSocketHub | undefined;

export const hermesSocketHub = (): HermesSocketHub => {
    sharedHub ??= new HermesSocketHub();
    return sharedHub;
};
