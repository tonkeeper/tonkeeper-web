import { HttpBodyError, withHttpErrorBody } from './httpError';

const REQUEST_TIMEOUT_STATUS = 408;

const unknownOutcomes = new WeakSet<object>();

/** Marks a failure after which the transaction may still be on chain. Returns the same error. */
export function markBroadcastOutcomeUnknown<T>(error: T): T {
    if (typeof error === 'object' && error !== null) unknownOutcomes.add(error);
    return error;
}

/** The transaction behind this failure may have been sent, so repeating it could send it twice. */
export const isBroadcastOutcomeUnknown = (error: unknown): boolean =>
    typeof error === 'object' && error !== null && unknownOutcomes.has(error);

/**
 * The error of a failed send request, with the server's text. Only a 4xx answer says that the
 * server did not take the transaction; a server fault or a lost answer leaves that open.
 */
export async function broadcastRequestError(error: unknown): Promise<unknown> {
    const failure = await withHttpErrorBody(error);
    const refused =
        failure instanceof HttpBodyError &&
        failure.status >= 400 &&
        failure.status < 500 &&
        failure.status !== REQUEST_TIMEOUT_STATUS;
    return refused ? failure : markBroadcastOutcomeUnknown(failure);
}
