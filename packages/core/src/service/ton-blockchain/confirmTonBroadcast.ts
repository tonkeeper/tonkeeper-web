import { Cell } from '@ton/core';

import { APIConfig } from '../../entries/apis';
import { BlockchainApi } from '../../tonApiV2';
import { delay } from '../../utils/common';

const signedMessages = new WeakMap<object, Cell>();

/** Keeps the signed external message with the error of its broadcast. Returns the same error. */
export const attachSignedMessage = <T>(error: T, message: Cell): T => {
    if (typeof error === 'object' && error !== null) signedMessages.set(error, message);
    return error;
};

export const signedMessageOf = (error: unknown): Cell | undefined =>
    typeof error === 'object' && error !== null ? signedMessages.get(error) : undefined;

const POLL_MS = 2_000;
const REBROADCAST_EVERY = 5;
/** Longer than the validity of a signed message, after which it cannot be executed. */
const CHECK_TIMEOUT_MS = 6 * 60_000;

/**
 * Follows a broadcast whose answer was lost: looks the message up by its hash
 * and sends the same bytes again, never signing anew. `false` when the check
 * stops without finding it, so the outcome stays unknown.
 */
export const confirmTonBroadcast = async (
    api: APIConfig,
    message: Cell,
    { signal }: { signal?: AbortSignal } = {}
): Promise<boolean> => {
    const blockchainApi = new BlockchainApi(api.tonApiV2);
    const deadline = Date.now() + CHECK_TIMEOUT_MS;
    for (let round = 1; !signal?.aborted && Date.now() < deadline; round++) {
        try {
            await blockchainApi.getBlockchainTransactionByMessageHash({
                msgId: message.hash().toString('hex')
            });
            return true;
        } catch {
            // Not on chain yet, or the lookup got no answer.
        }
        await delay(POLL_MS);
        if (!signal?.aborted && round % REBROADCAST_EVERY === 0) {
            try {
                await blockchainApi.sendBlockchainMessage({
                    sendBlockchainMessageRequest: { boc: message.toBoc().toString('base64') }
                });
                return true;
            } catch {
                // A refused repeat says nothing about the first send.
            }
        }
    }
    return false;
};
