import { perpsApiBasePath } from '../perpsApiBasePath';
import { PerpsTradingError } from './perpsTradingError';

/** Past this offset the device clock is not trusted to sign Lighter deadlines. */
export const PERPS_MAX_DEVICE_SKEW_MS = 60_000;

const SERVER_DATE_TIMEOUT_MS = 10_000;

/** Every tk-perps answer carries `Date`, a refusal too, so any request tells the time. */
const fetchPerpsServerDate = async (): Promise<Date | undefined> => {
    // A signature waits on this answer: a request that never ends must not hold it forever.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SERVER_DATE_TIMEOUT_MS);
    try {
        const response = await fetch(perpsApiBasePath(), {
            method: 'HEAD',
            cache: 'no-store',
            signal: controller.signal
        });
        const header = response.headers.get('date');
        return header ? new Date(header) : undefined;
    } finally {
        clearTimeout(timer);
    }
};

/**
 * The venue's time as tk-perps reports it in the `Date` header. Lighter
 * deadlines are signed on it, never on the device clock alone: `sync` asks
 * for it before a signature when no answer has brought it yet.
 */
export class PerpsServerClock {
    private offsetMs: number | undefined;

    private syncing: Promise<void> | undefined;

    constructor(
        private readonly fetchServerDate: () => Promise<Date | undefined> = fetchPerpsServerDate
    ) {}

    get serverOffsetMs(): number | undefined {
        return this.offsetMs;
    }

    record(serverDate: Date, receivedAtMs: number = Date.now()): void {
        const serverMs = serverDate.getTime();
        if (Number.isFinite(serverMs)) {
            this.offsetMs = Math.round(serverMs - receivedAtMs);
        }
    }

    /** A cross-origin `Date` is readable only because tk-perps lists it in `Access-Control-Expose-Headers`. */
    recordResponse(response: Response): void {
        const header = response.headers.get('date');
        if (header) this.record(new Date(header));
    }

    /** Learns the server time when no answer has given it yet. A failed request leaves it unknown. */
    async sync(): Promise<void> {
        if (this.offsetMs !== undefined) return;
        if (!this.syncing) {
            this.syncing = (async () => {
                const sentAtMs = Date.now();
                const serverDate = await this.fetchServerDate().catch(() => undefined);
                // The server stamped the answer somewhere between the request and the reply.
                if (serverDate) this.record(serverDate, Math.round((sentAtMs + Date.now()) / 2));
            })().finally(() => {
                this.syncing = undefined;
            });
        }
        await this.syncing;
    }

    get isDeviceClockSkewed(): boolean {
        return this.offsetMs !== undefined && Math.abs(this.offsetMs) > PERPS_MAX_DEVICE_SKEW_MS;
    }

    /** `undefined` when the device is too far off for the server time to be taken on trust. */
    trustedServerNowMs(deviceNowMs: number = Date.now()): number | undefined {
        if (this.isDeviceClockSkewed) return undefined;
        return deviceNowMs + (this.offsetMs ?? 0);
    }

    /** Server time for a read that signs nothing; the device clock when no offset is trusted. */
    serverNowMs(deviceNowMs: number = Date.now()): number {
        return this.trustedServerNowMs(deviceNowMs) ?? deviceNowMs;
    }

    /**
     * Throws while the server time is unknown or the device clock is clearly
     * wrong; a deadline is never signed on either. Await `sync` first.
     */
    signingNowMs(deviceNowMs: number = Date.now()): number {
        if (this.offsetMs === undefined) throw new PerpsTradingError('serverTimeUnknown');
        const now = this.trustedServerNowMs(deviceNowMs);
        if (now === undefined) throw new PerpsTradingError('deviceClockSkew');
        return now;
    }
}

export const perpsServerClock = new PerpsServerClock();
