import { AppKey } from '../../../Keys';
import type { IStorage } from '../../../Storage';
import { perpsExclusive } from '../trading/perpsExclusive';
import { keepUnreadablePerpsJournal } from '../perpsWalletData';

/**
 * Where a withdrawal stands. `reviewed` is written before the transfer is
 * signed and means nothing was sent. `signed` holds the signed transfer
 * before it goes out; `sending` while it is posted; `accepted` once Lighter
 * took it. `unknown` is a send whose answer never came, or a refusal the
 * backend asked to re-sign: neither is sent again. `settled` and `rejected`
 * are the relay's verdict; `unconfirmed` is a withdrawal nobody could
 * confirm within its window, which is not proof that it failed.
 */
export type PerpsWithdrawStage =
    | 'reviewed'
    | 'signed'
    | 'sending'
    | 'accepted'
    | 'unknown'
    | 'settled'
    | 'rejected'
    | 'unconfirmed';

/** The signed Lighter transfer, kept byte for byte. */
export interface PerpsWithdrawSignedStep {
    readonly nonce: string;
    /** On the server clock. */
    readonly expiresAtMs: number;
    readonly txType: number;
    readonly txInfo: string;
    readonly txHash: string;
}

export interface PerpsPendingWithdrawal {
    /** The client's own id, sent with the transfer so the backend names it back. */
    readonly operationId: string;
    readonly walletId: string;
    readonly createdAtMillis: number;
    readonly updatedAtMillis: number;
    readonly stage: PerpsWithdrawStage;
    readonly accountIndex: string;
    readonly apiKeyIndex: number;
    /** USDC units that left the perps balance: the transfer and Lighter's fee. */
    readonly debitUnits: string;
    readonly feeUnits: string;
    readonly destinationAssetId: string;
    readonly destinationSymbol: string;
    readonly destinationDecimals: number;
    readonly recipient: string;
    readonly quoteId: string;
    readonly executionId: string;
    readonly quoteExpiresAtMs: number;
    readonly minimumOutputUnits: string;
    /** The quote’s expected time to arrive; absent when the backend gave none. */
    readonly estimatedDurationSeconds?: number;
    readonly step?: PerpsWithdrawSignedStep;
    readonly l1TxHash?: string;
    readonly failureReason?: string;
    /** When the outcome was shown to the user. */
    readonly seenAtMillis?: number;
}

/** The backend asked for the transfer to be signed again: it was not sent, and the user was told so. */
export const PERPS_WITHDRAW_RESIGN_REQUIRED = 'resign_required';

/** A signed transfer that may be on its way, and whose outcome is not known yet. */
export const withdrawalIsInFlight = (withdrawal: PerpsPendingWithdrawal): boolean =>
    withdrawal.stage === 'signed' ||
    withdrawal.stage === 'sending' ||
    withdrawal.stage === 'accepted' ||
    withdrawal.stage === 'unknown';

/** Money that left, or may have left, the perps balance and has not arrived yet. */
export const withdrawalIsPending = (withdrawal: PerpsPendingWithdrawal): boolean =>
    withdrawalIsInFlight(withdrawal) && withdrawal.failureReason !== PERPS_WITHDRAW_RESIGN_REQUIRED;

export const withdrawalIsClosed = (withdrawal: PerpsPendingWithdrawal): boolean =>
    withdrawal.stage === 'settled' ||
    withdrawal.stage === 'rejected' ||
    withdrawal.stage === 'unconfirmed';

export class PerpsWithdrawJournalError extends Error {
    constructor(readonly kind: 'missing' | 'newerVersion', detail: string) {
        super(`perps withdraw journal: ${kind} (${detail})`);
        this.name = 'PerpsWithdrawJournalError';
    }
}

interface Contents {
    readonly version: number;
    readonly withdrawals: Record<string, PerpsPendingWithdrawal>;
}

const CURRENT_VERSION = 1;

const empty = (): Contents => ({ version: CURRENT_VERSION, withdrawals: {} });

const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

const isWithdrawal = (value: unknown): value is PerpsPendingWithdrawal =>
    isRecord(value) &&
    typeof value.operationId === 'string' &&
    typeof value.walletId === 'string' &&
    typeof value.createdAtMillis === 'number' &&
    typeof value.stage === 'string' &&
    typeof value.accountIndex === 'string' &&
    typeof value.executionId === 'string' &&
    typeof value.debitUnits === 'string';

/**
 * One wallet's withdrawals from the moment before the transfer is signed
 * until the relay settles it. The signed transfer is written before it is
 * posted, so a reload in the middle of a send finds it and follows it
 * instead of signing another. Every change is one read-modify-write that no
 * other journal of the same wallet can interleave with.
 */
export class PerpsWithdrawJournal {
    private readonly key: string;

    constructor(
        private readonly storage: IStorage,
        private readonly walletId: string,
        environment: string
    ) {
        this.key = `${AppKey.PERPS_WITHDRAW_JOURNAL}_${walletId}_${environment}`;
    }

    insert(withdrawal: PerpsPendingWithdrawal): Promise<PerpsPendingWithdrawal> {
        return this.mutate(contents => {
            if (contents.withdrawals[withdrawal.operationId]) {
                throw new Error(`perps withdraw journal: ${withdrawal.operationId} exists`);
            }
            return {
                contents: {
                    ...contents,
                    withdrawals: { ...contents.withdrawals, [withdrawal.operationId]: withdrawal }
                },
                value: withdrawal
            };
        });
    }

    /** Applies `change` to the stored withdrawal and answers the result. */
    update(
        operationId: string,
        change: (withdrawal: PerpsPendingWithdrawal) => PerpsPendingWithdrawal
    ): Promise<PerpsPendingWithdrawal> {
        return this.mutate(contents => {
            const current = contents.withdrawals[operationId];
            if (!current) throw new PerpsWithdrawJournalError('missing', operationId);
            const next = { ...change(current), updatedAtMillis: Date.now() };
            return {
                contents: {
                    ...contents,
                    withdrawals: { ...contents.withdrawals, [operationId]: next }
                },
                value: next
            };
        });
    }

    async all(): Promise<PerpsPendingWithdrawal[]> {
        return Object.values((await this.read()).withdrawals);
    }

    /**
     * With `onlyAt`, the record goes only while it is still at that stage: another
     * tab may have moved it on since it was read.
     */
    remove(operationId: string, onlyAt?: PerpsWithdrawStage): Promise<void> {
        return this.mutate(contents => {
            const current = contents.withdrawals[operationId];
            if (!current || (onlyAt !== undefined && current.stage !== onlyAt)) {
                return { contents, value: undefined };
            }
            const { [operationId]: _removed, ...withdrawals } = contents.withdrawals;
            return { contents: { ...contents, withdrawals }, value: undefined };
        });
    }

    private mutate<T>(
        change: (contents: Contents) => { contents: Contents; value: T }
    ): Promise<T> {
        return perpsExclusive(this.key, async () => {
            const current = await this.read();
            const { contents, value } = change(current);
            if (contents !== current) await this.storage.set(this.key, JSON.stringify(contents));
            return value;
        });
    }

    /**
     * A document that cannot be read is kept under a second key as evidence
     * of what may still be on its way, and the journal starts over. Records
     * that do not parse are left out one by one.
     */
    private async read(): Promise<Contents> {
        const stored = await this.storage.get<string>(this.key);
        if (stored === null || stored === undefined) return empty();
        let root: unknown;
        try {
            root = JSON.parse(stored);
        } catch {
            root = undefined;
        }
        if (!isRecord(root) || !isRecord(root.withdrawals)) {
            await keepUnreadablePerpsJournal(this.storage, this.walletId, this.key, stored);
            await this.storage.delete(this.key);
            return empty();
        }
        if (typeof root.version === 'number' && root.version > CURRENT_VERSION) {
            throw new PerpsWithdrawJournalError('newerVersion', String(root.version));
        }
        return {
            version: CURRENT_VERSION,
            withdrawals: Object.fromEntries(
                Object.entries(root.withdrawals).filter(
                    (entry): entry is [string, PerpsPendingWithdrawal] => isWithdrawal(entry[1])
                )
            )
        };
    }
}
