export interface HttpErrorBody {
    status: number;
    message?: string;
    errorKey?: string;
    /** The unparsed body, for substring checks only; never shown to the user. */
    raw?: string;
}

export const BATTERY_PENDING_MESSAGES_ERROR_KEY = 'err-gasless-pending-messages';

const httpErrorBodies = new WeakMap<object, Promise<HttpErrorBody>>();

/**
 * The generated clients reject with "Response returned an error code" and
 * leave the status and the relay's own explanation on `error.response`.
 * Memoized per error because a response body can be read only once.
 */
export function readHttpErrorBody(error: unknown): Promise<HttpErrorBody> | undefined {
    const response = (error as { response?: unknown } | null)?.response as Response | undefined;
    if (!response || typeof response.status !== 'number') {
        return undefined;
    }
    const known = httpErrorBodies.get(error as object);
    if (known) {
        return known;
    }
    const body = (async (): Promise<HttpErrorBody> => {
        let raw: string | undefined;
        try {
            raw = await response.text();
            const json = JSON.parse(raw);
            return {
                raw,
                status: response.status,
                message: typeof json?.error === 'string' ? json.error : undefined,
                errorKey: typeof json?.['error-key'] === 'string' ? json['error-key'] : undefined
            };
        } catch {
            return { status: response.status, raw };
        }
    })();
    httpErrorBodies.set(error as object, body);
    return body;
}

/** A failed HTTP call whose body is already read: the server's text and the status survive. */
export class HttpBodyError extends Error {
    public readonly status: number;

    public readonly errorKey?: string;

    /** The text the server sent; unset when the body had none and `message` is a fallback. */
    public readonly serverMessage?: string;

    constructor(body: HttpErrorBody, public readonly cause?: unknown) {
        super(body.message ?? (cause instanceof Error ? cause.message : 'HTTP error'));
        this.name = 'HttpBodyError';
        this.status = body.status;
        this.errorKey = body.errorKey;
        this.serverMessage = body.message;
    }
}

const MAX_REASON_LENGTH = 160;

/** The server text that is fit to show: a non-empty answer to a refused (4xx) request. */
export function safeHttpReason(error: {
    status: number;
    serverMessage?: string;
}): string | undefined {
    const text = error.serverMessage?.trim();
    return text && error.status >= 400 && error.status < 500
        ? text.slice(0, MAX_REASON_LENGTH)
        : undefined;
}

/** Returns an error that carries the response body's text and status; other errors pass through. */
export async function withHttpErrorBody(error: unknown): Promise<unknown> {
    const body = await readHttpErrorBody(error);
    return body ? new HttpBodyError(body, error) : error;
}
