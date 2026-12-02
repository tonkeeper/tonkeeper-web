import type { AccountConnectionHttp } from './connectionService';

const MAX_HANDLED_REQUESTS = 500;

type RequestConnection = Pick<AccountConnectionHttp, 'clientSessionId'>;

/** Rpc ids are per-session counters chosen by each dApp, so the key must include the session. */
const handledRequestKeys = new Set<string>();

const toKey = (connection: RequestConnection, id: string | number) =>
    `${connection.clientSessionId}:${id}`;

export const markRequestHandled = (connection: RequestConnection, id: string | number) => {
    const key = toKey(connection, id);
    handledRequestKeys.delete(key);
    handledRequestKeys.add(key);

    if (handledRequestKeys.size > MAX_HANDLED_REQUESTS) {
        const oldest = handledRequestKeys.values().next().value;
        if (oldest !== undefined) {
            handledRequestKeys.delete(oldest);
        }
    }
};

export const isRequestHandled = (connection: RequestConnection, id: string | number) =>
    handledRequestKeys.has(toKey(connection, id));

export const resetHandledRequests = () => handledRequestKeys.clear();
