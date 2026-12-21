import { Cell } from '@ton/core';
import { ApiResponse } from '../../../batteryApi/runtime';

/**
 * A Battery send puts the relayer's external message on chain, not the one the wallet signed, so
 * the wallet's own hash never shows up in the indexer. Keyed by the signed message's hash, since
 * callers rebuild the cell from its BOC.
 */
const relayerHashes = new Map<string, string>();
const MAX_ENTRIES = 64;

const ownHash = (external: Cell) => external.hash().toString('hex');

export function rememberRelayerMessageHash(external: Cell, response: ApiResponse<unknown>) {
    const relayerHash = response.raw.headers
        .get('X-Battery-Relayer-Message-Hash')
        ?.trim()
        .replace(/^0x/i, '')
        .toLowerCase();
    if (!relayerHash || !/^[0-9a-f]{64}$/.test(relayerHash)) {
        return;
    }

    if (relayerHashes.size >= MAX_ENTRIES) {
        const oldest = relayerHashes.keys().next().value;
        if (oldest !== undefined) {
            relayerHashes.delete(oldest);
        }
    }
    relayerHashes.set(ownHash(external), relayerHash);
}

/** Hex hash of the external message that reaches the chain for a message the wallet sent. */
export function sentMessageHash(external: Cell): string {
    const hash = ownHash(external);
    return relayerHashes.get(hash) ?? hash;
}
