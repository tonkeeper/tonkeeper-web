import { PerpsApi, toPerpsApiError } from '../perpsApi';
import { PerpsTradingError, perpsTradingErrorFromApi } from './perpsTradingError';

const normalizedHash = (hash: string) => {
    const value = hash.trim().toLowerCase();
    return value.startsWith('0x') ? value.slice(2) : value;
};

const maxNonce = (first: bigint, ...rest: (bigint | undefined)[]): bigint =>
    rest.reduce<bigint>((max, value) => (value !== undefined && value > max ? value : max), first);

/**
 * One account's way to the venue: operations run one at a time, and the
 * nonce cursor hands out each nonce once. The venue nonce is read again
 * before each operation, as other devices and tabs sign with the same key;
 * within one operation nonces are issued locally, so steps signed back to
 * back never wait for a read.
 */
export class PerpsSubmitLane {
    private tail: Promise<unknown> = Promise.resolve();

    private cursor: bigint | undefined;

    /** The highest nonce the venue took from this lane: a read may not count it yet. */
    private acceptedNonce: bigint | undefined;

    constructor(private readonly api: PerpsApi, private readonly apiKeyIndex: number) {}

    /** Runs `body` after every operation queued before it has finished. */
    run<T>(body: () => Promise<T>): Promise<T> {
        const result = this.tail.then(body);
        this.tail = result.catch(() => undefined);
        return result;
    }

    async nextNonce(): Promise<bigint> {
        if (this.cursor !== undefined) return this.issueAfter(this.cursor);
        const remote = await this.venueNonce();
        // A read that overlapped another caller's read must not hand out the
        // nonce that caller already took.
        if (this.cursor !== undefined) return this.issueAfter(this.cursor);
        const accepted = this.acceptedNonce;
        const first = accepted !== undefined && accepted + 1n > remote ? accepted + 1n : remote;
        this.cursor = first;
        return first;
    }

    /**
     * Reads the venue nonce ahead of an operation's first signing and takes it
     * as the cursor. A nonce this lane issued but the venue never took does not
     * hold the cursor up; one the venue took does, in case the read does not
     * count it yet. A failed read drops the cursor, so the signing reads the
     * venue again instead of trusting it.
     */
    async warmNonce(): Promise<void> {
        await this.resyncNonce().catch(() => undefined);
    }

    async resyncNonce(): Promise<void> {
        const before = this.cursor;
        let remote: bigint;
        try {
            remote = await this.venueNonce();
        } catch (e) {
            // A failed refresh must not leave a stale cursor behind.
            if (this.cursor === before) this.cursor = undefined;
            throw e;
        }
        const issuedDuringRead = this.cursor !== before ? this.cursor : undefined;
        // `nextNonce` returns the cursor plus one, so the cursor sits one below the venue's.
        this.cursor = maxNonce(remote - 1n, this.acceptedNonce, issuedDuringRead);
    }

    /** Signs the next step with `nonce` again: the venue refused that step, not the nonce. */
    reuseNonce(nonce: bigint): void {
        if (nonce < 0n) throw new PerpsTradingError('validation', 'nonce to reuse is negative');
        this.cursor = nonce - 1n;
    }

    /** The venue refused `nonce` before using it: the next step signs with it again. */
    returnUnconsumedNonce(nonce: bigint): void {
        if (this.cursor === nonce) this.cursor = nonce - 1n;
    }

    forgetNonce(): void {
        this.cursor = undefined;
    }

    /**
     * Sends one signed transaction. A 200 means the relay accepted it, not
     * that it filled; the answer must name the same transaction back.
     * `nonce` is the one the transaction is signed with; once the relay takes
     * it, no read lowers the cursor below it. `operationId` names the funding
     * operation the transaction carries out, for the backend to name it back.
     */
    async send(
        txType: number,
        txInfo: string,
        txHash: string,
        nonce: bigint | undefined,
        operationId?: string
    ): Promise<void> {
        const response = await this.api.transactions
            .sendTransactions({
                sendTransactionsRequest: { transactions: [{ txType, txInfo }], operationId }
            })
            .catch(async e => {
                throw perpsTradingErrorFromApi(await toPerpsApiError(e));
            });
        const sent = response.transactions;
        const expected = normalizedHash(txHash);
        if (
            sent.length !== 1 ||
            sent[0].txType !== txType ||
            !expected ||
            normalizedHash(sent[0].txHash ?? '') !== expected
        ) {
            throw new PerpsTradingError(
                'protocolFailure',
                'send response does not match the submitted transaction'
            );
        }
        if (nonce !== undefined) this.acceptedNonce = maxNonce(nonce, this.acceptedNonce);
    }

    private async venueNonce(): Promise<bigint> {
        const { nonce } = await this.api.transactions
            .getNextNonce({ apiKeyIndex: this.apiKeyIndex })
            .catch(async e => {
                throw perpsTradingErrorFromApi(await toPerpsApiError(e));
            });
        if (!Number.isSafeInteger(nonce) || nonce < 0) {
            throw new PerpsTradingError('validation', 'nonce response is not a valid nonce');
        }
        return BigInt(nonce);
    }

    private issueAfter(cursor: bigint): bigint {
        const next = cursor + 1n;
        this.cursor = next;
        return next;
    }
}

const lanes = new Map<string, PerpsSubmitLane>();

/**
 * One lane per account and key for the whole app: screens build their own
 * trading scope, and a second lane would hand out a nonce the first one
 * already used.
 */
export const perpsSubmitLane = (args: {
    walletId: string;
    accountIndex: bigint;
    apiKeyIndex: number;
    api: PerpsApi;
}): PerpsSubmitLane => {
    const key = `${args.walletId}:${args.accountIndex}:${args.apiKeyIndex}`;
    let lane = lanes.get(key);
    if (!lane) {
        lane = new PerpsSubmitLane(args.api, args.apiKeyIndex);
        lanes.set(key, lane);
    }
    return lane;
};
