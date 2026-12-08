import type { TonTransport } from '@ton-community/ton-ledger';
import { getLedgerAccountPathByIndex } from './utils';
import { pTimeout } from '../../utils/common';

export const isAppOpenTimeout = 300;
export const getAddressTimeout = 3000;
export const retryEvery = 300;
export const notReadyTimeout = 1000;
export const totalTimeout = 12000;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const isTimeout = (err: unknown) => err instanceof Error && err.message === 'Timeout exceeded';

/**
 * A slow device (Nano S) can miss the request limits even with the TON app open, so timeouts are
 * retried for up to `totalTimeout`. An unanswered request blocks the transport, so after a
 * timeout the transport is reopened before the next attempt.
 *
 * A device that answers "not open" or "locked" is retried only for `notReadyTimeout`, so the user
 * sees the error quickly.
 *
 * Once `signal` aborts, the loop stops without touching the device: a newer pairing attempt
 * may already use the same device.
 */
export const waitTonAppReady = async (
    initialTransport: TonTransport,
    reconnect: (previous: TonTransport) => Promise<TonTransport>,
    signal?: AbortSignal
): Promise<TonTransport | null> => {
    const startedAt = Date.now();
    const deadline = startedAt + totalTimeout;
    const remaining = () => Math.max(deadline - Date.now(), 0);
    let tonTransport = initialTransport;

    while (remaining() > 0 && !signal?.aborted) {
        let timedOut = false;
        try {
            if (await pTimeout(tonTransport.isAppOpen(), Math.min(isAppOpenTimeout, remaining()))) {
                // Workaround for Ledger S, this is a way to check if it is unlocked.
                // There will be an error with code 0x530c
                await pTimeout(
                    tonTransport.getAddress(getLedgerAccountPathByIndex(0)),
                    Math.min(getAddressTimeout, remaining())
                );
                return signal?.aborted ? null : tonTransport;
            }
        } catch (err: unknown) {
            console.error(err);
            timedOut = isTimeout(err);
        }

        if (signal?.aborted) {
            return null;
        }

        if (!timedOut && Date.now() - startedAt >= notReadyTimeout) {
            return null;
        }

        if (timedOut && remaining() > 0) {
            try {
                tonTransport = await pTimeout(reconnect(tonTransport), remaining());
            } catch (err: unknown) {
                console.error(err);
            }
        }

        await wait(retryEvery);
    }

    return null;
};
