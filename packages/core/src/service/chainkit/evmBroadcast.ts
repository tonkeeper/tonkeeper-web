import type { Account, ChainMediator } from '@tonkeeper/chainkit';
import { hexlify, keccak256 } from 'ethers';

import { chainkit } from '../../chains/chainkitLoader';
import { markBroadcastOutcomeUnknown } from '../../utils/broadcastOutcome';
import { delay } from '../../utils/common';
import { mayHaveReachedChain } from './chainKitErrors';
import type { ChainKitNetwork } from './chainKitClient';

export interface EvmSignedTransaction {
    /** The signed RLP bytes, `0x`-hex: what every broadcast of this payment sends. */
    raw: string;
    hash: string;
}

/** How a caller follows, and abandons, a broadcast whose result is not known. */
export interface BroadcastStatusOptions {
    onChecking?: () => void;
    signal?: AbortSignal;
}

const EVM_NETWORKS: ReadonlySet<ChainKitNetwork> = new Set<ChainKitNetwork>([
    'eth',
    'base',
    'bsc',
    'arb',
    'polygon',
    'avax',
    'robinhood'
]);

export const isEvmChainKitNetwork = (network: ChainKitNetwork): boolean =>
    EVM_NETWORKS.has(network);

/** Field 1 (`encoded`) of chain-kit's protobuf EVM `SigningOutput`. */
export const signedEvmTransaction = (signingOutput: Int8Array): EvmSignedTransaction => {
    const bytes = Uint8Array.from(signingOutput);
    if (bytes[0] !== 0x0a) {
        throw new Error('Signing output carries no transaction');
    }
    let offset = 1;
    let length = 0;
    for (let shift = 0; ; shift += 7) {
        const byte = bytes[offset++];
        length += (byte & 0x7f) * 2 ** shift;
        if (!(byte & 0x80)) break;
    }
    const encoded = bytes.slice(offset, offset + length);
    return { raw: hexlify(encoded), hash: keccak256(encoded) };
};

const refusals = new WeakSet<object>();

/** The node's definite answer: this payment is not on chain and will not get there. */
export const isEvmBroadcastRefusal = (error: unknown): boolean =>
    typeof error === 'object' && error !== null && refusals.has(error);

const refused = <T>(error: T): T => {
    if (typeof error === 'object' && error !== null) refusals.add(error);
    return error;
};

export class EvmNonceTakenError extends Error {
    constructor() {
        super('Nonce too low: the nonce is used by another transaction');
        this.name = 'EvmNonceTakenError';
    }
}

const errorText = (error: unknown): string => {
    let text = '';
    let current: unknown = error;
    for (let depth = 0; depth < 8 && current instanceof Error; depth++) {
        text += ` ${current.message}`;
        current = (current as { error?: unknown }).error ?? (current as { cause?: unknown }).cause;
    }
    return text;
};

type SendResult = 'accepted' | 'nonceTaken' | { error: unknown };

type LookupResult = 'found' | 'missing' | 'unanswered';

const POLL_MS = 2_000;
const CALL_TIMEOUT_MS = 15_000;
const REBROADCAST_EVERY = 5;
/** Lookups that must answer "no such transaction" before a used nonce is another payment's. */
const NONCE_TAKEN_MISSES = 5;

const withTimeout = <T>(promise: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Request timed out')), CALL_TIMEOUT_MS);
        promise.then(resolve, reject).finally(() => clearTimeout(timer));
    });

/**
 * Broadcasts signed bytes and answers their hash once the network has them.
 * While the result is unknown it looks the hash up and sends the same bytes
 * again, so no retry ever needs a second signature. Throws a refusal (see
 * {@link isEvmBroadcastRefusal}) when the payment is definitely not sent, and
 * an unknown-outcome error when `signal` stops the checking.
 */
export const broadcastEvmTransaction = async ({
    mediator,
    account,
    transaction,
    sentBefore,
    onChecking,
    signal
}: {
    mediator: ChainMediator;
    account: Account;
    transaction: EvmSignedTransaction;
    /** These bytes may have left the wallet earlier, so a refusal now decides nothing. */
    sentBefore?: boolean;
} & BroadcastStatusOptions): Promise<string> => {
    const { raw, hash } = transaction;

    const send = async (): Promise<SendResult> => {
        let error: unknown;
        try {
            const result = await withTimeout(mediator.transaction.sendRawTransaction(account, raw));
            if (result.isOk) return 'accepted';
            error = result.error;
        } catch (e) {
            error = e;
        }
        const text = errorText(error);
        if (/already known|already imported/i.test(text)) return 'accepted';
        if (/nonce too low/i.test(text) || error instanceof chainkit().NodeError.NonceTaken) {
            return 'nonceTaken';
        }
        return { error };
    };

    const lookup = async (): Promise<LookupResult> => {
        try {
            const found = await withTimeout(
                mediator.transaction.findTransaction(account, hash, 0n)
            );
            if (found.isOk) return 'found';
            return found.error instanceof chainkit().TxError.NotFound ? 'missing' : 'unanswered';
        } catch {
            return 'unanswered';
        }
    };

    const first = await send();
    if (first === 'accepted') return hash;
    let nonceTaken = first === 'nonceTaken';
    if (first !== 'nonceTaken' && !sentBefore && !mayHaveReachedChain(first.error)) {
        if ((await lookup()) === 'found') return hash;
        throw refused(first.error);
    }

    onChecking?.();
    let misses = 0;
    for (let round = 1; !signal?.aborted; round++) {
        const state = await lookup();
        if (state === 'found') return hash;
        if (nonceTaken && state === 'missing' && ++misses >= NONCE_TAKEN_MISSES) {
            throw refused(new EvmNonceTakenError());
        }
        await delay(POLL_MS);
        // A node that refuses a repeat says nothing about the first send, so only
        // acceptance and a used nonce change what is known.
        if (!nonceTaken && !signal?.aborted && round % REBROADCAST_EVERY === 0) {
            const again = await send();
            if (again === 'accepted') return hash;
            nonceTaken = again === 'nonceTaken';
        }
    }
    throw markBroadcastOutcomeUnknown(new Error('Transaction status is unknown'));
};
