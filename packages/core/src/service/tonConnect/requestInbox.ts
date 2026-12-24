import type { TonConnectAppRequestPayload } from '../../entries/tonConnect';

type Listener = (request: TonConnectAppRequestPayload) => void;

const isExpired = (request: TonConnectAppRequestPayload) =>
    request.kind === 'sendTransaction' && request.payload.valid_until * 1000 <= Date.now();

/**
 * Passes dApp requests to the UI. The UI does not listen while the app is locked or still loading,
 * so a request that arrives then waits for the next listener and is delivered once.
 *
 * Only the newest request waits: one request is confirmed at a time, and a dApp whose request got
 * no answer sends it again. An expired transaction is dropped, because the user may have completed
 * the payment another way in the meantime.
 */
export class TonConnectRequestInbox {
    private listeners: Listener[] = [];

    private waiting: TonConnectAppRequestPayload | undefined;

    public push(request: TonConnectAppRequestPayload) {
        if (this.listeners.length === 0) {
            this.waiting = request;
            return;
        }
        this.listeners.forEach(listener => listener(request));
    }

    public subscribe(listener: Listener): () => void {
        this.listeners.push(listener);

        const request = this.waiting;
        this.waiting = undefined;
        if (request && !isExpired(request)) {
            listener(request);
        }

        return () => {
            this.listeners = this.listeners.filter(item => item !== listener);
        };
    }
}
