import { AppKey } from '../../../Keys';
import type { IStorage } from '../../../Storage';
import type { DepositPendingStepEnum } from '../../../perpsApiGenerated';
import { perpsExclusive } from '../trading/perpsExclusive';
import { keepUnreadablePerpsJournal } from '../perpsWalletData';
import type { PerpsDepositRoute } from './perpsDepositQuote';
import type { PerpsOperationSource, PerpsSignedStep } from './perpsOperationSender';

/**
 * Where a deposit stands. `sourcePending` until its payment is out;
 * `registrationPending` once sent while the backend has no record of it yet;
 * `registeredPending` while the backend follows it; `needsAuthorization` when
 * it was sent without a record to post. `unconfirmed` is the backend's
 * `unfunded` or `expired`: not seen within its watch window, which is not
 * proof that the money never arrived.
 */
export type PerpsDepositStage =
    | 'sourcePending'
    | 'registrationPending'
    | 'registeredPending'
    | 'needsAuthorization'
    | 'credited'
    | 'unconfirmed'
    | 'failed'
    | 'refunded';

/** The body of `POST /funding/deposit`, kept so that every retry posts the same one. */
export interface PerpsDepositRegistration {
    readonly operationId: string;
    readonly assetId: string;
    /** Declared in USDC, as a decimal string. */
    readonly amount: string;
    /** A direct deposit is named by its gateway call. */
    readonly l1TxHash?: string;
    /** A deposit paid from another chain is named by the execution that delivers it. */
    readonly executionId?: string;
    /** The transaction the wallet signed on the source chain, for a deposit named by its execution. */
    readonly sourceTxHash?: string;
}

/** The quoted operation and what has been signed of it. */
export interface PerpsDepositTransmission {
    /** The backend's id of the quoted operation. */
    readonly operationId: string;
    readonly payloadsJson: string;
    readonly source: PerpsOperationSource;
    readonly expiresAtMs: number;
    readonly steps: readonly PerpsSignedStep[];
}

/** One deposit from the moment before its first signature until the backend closes it. */
export interface PerpsPendingDeposit {
    /** The client's own id, the idempotency key the deposit is recorded under. */
    readonly operationId: string;
    readonly walletId: string;
    readonly createdAtMillis: number;
    readonly stage: PerpsDepositStage;
    readonly route: PerpsDepositRoute;
    readonly beneficiary: string;
    readonly sourceAssetId: string;
    readonly sourceSymbol: string;
    readonly sourceDecimals: number;
    readonly sourceAmountUnits: string;
    /** USDC units the quote credits. */
    readonly depositAmountUnits: string;
    readonly quoteId: string;
    readonly executionId?: string;
    readonly estimatedDurationSeconds?: number;
    readonly transmission: PerpsDepositTransmission;
    readonly registration?: PerpsDepositRegistration;
    readonly depositId?: string;
    readonly pendingStep?: DepositPendingStepEnum;
    /** What Lighter credited, in USDC; a credit can come without it. */
    readonly creditedAmount?: string;
    readonly accountIndex?: number;
    readonly failureReason?: string;
    /** When the outcome was shown to the user. */
    readonly seenAtMillis?: number;
}

/** Whether the payment itself is unfinished: confirming again resumes it instead of paying anew. */
export const depositRequiresResume = (deposit: PerpsPendingDeposit): boolean =>
    deposit.stage === 'sourcePending' || deposit.stage === 'needsAuthorization';

export const depositBlocksNewPayment = (deposit: PerpsPendingDeposit): boolean =>
    deposit.stage === 'sourcePending';

/** Money this deposit sent that the perps balance does not show yet. */
export const depositIsInFlight = (deposit: PerpsPendingDeposit): boolean =>
    deposit.stage === 'sourcePending' ||
    deposit.stage === 'registrationPending' ||
    deposit.stage === 'registeredPending' ||
    deposit.stage === 'needsAuthorization';

/** Closed by the backend, one way or another. */
export const depositIsClosed = (deposit: PerpsPendingDeposit): boolean =>
    deposit.stage === 'credited' ||
    deposit.stage === 'failed' ||
    deposit.stage === 'refunded' ||
    deposit.stage === 'unconfirmed';

/**
 * The record to post now: the stored one, naming the source transaction once
 * its hash is known. A direct deposit is named by its gateway call already.
 */
export const depositRegistrationBody = (
    deposit: PerpsPendingDeposit
): PerpsDepositRegistration | undefined => {
    const { registration } = deposit;
    if (!registration) return undefined;
    const mainId = depositMainPayloadId(deposit);
    const mainHash = deposit.transmission.steps.find(step => step.payloadId === mainId)?.hash;
    return {
        ...registration,
        sourceTxHash: registration.executionId ? mainHash ?? registration.sourceTxHash : undefined
    };
};

/** The payload a deposit pays with: the last one, behind any approval. */
export const depositMainPayloadId = (deposit: PerpsPendingDeposit): string | undefined => {
    const payloads: unknown = JSON.parse(deposit.transmission.payloadsJson);
    const last: unknown = Array.isArray(payloads) ? payloads[payloads.length - 1] : undefined;
    const id = (last as { id?: unknown } | undefined)?.id;
    return typeof id === 'string' ? id : undefined;
};

export class PerpsFundingJournalError extends Error {
    constructor(readonly kind: 'missing' | 'newerVersion', detail: string) {
        super(`perps funding journal: ${kind} (${detail})`);
        this.name = 'PerpsFundingJournalError';
    }
}

interface Contents {
    readonly version: number;
    readonly deposits: Record<string, PerpsPendingDeposit>;
}

const CURRENT_VERSION = 1;

const empty = (): Contents => ({ version: CURRENT_VERSION, deposits: {} });

const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

const isDeposit = (value: unknown): value is PerpsPendingDeposit =>
    isRecord(value) &&
    typeof value.operationId === 'string' &&
    typeof value.walletId === 'string' &&
    typeof value.createdAtMillis === 'number' &&
    typeof value.stage === 'string' &&
    typeof value.sourceAssetId === 'string' &&
    typeof value.sourceAmountUnits === 'string' &&
    typeof value.depositAmountUnits === 'string' &&
    isRecord(value.transmission) &&
    typeof value.transmission.payloadsJson === 'string' &&
    Array.isArray(value.transmission.steps);

/**
 * One wallet's deposits that were signed, or were about to be, and are not
 * closed yet. Each is written before its first signature, and every signature
 * before its broadcast, so a reload in the middle of a payment finds what was
 * sent and never pays twice. Every change is one read-modify-write that no
 * other journal of the same wallet can interleave with.
 */
export class PerpsFundingJournal {
    private readonly key: string;

    constructor(
        private readonly storage: IStorage,
        private readonly walletId: string,
        environment: string
    ) {
        this.key = `${AppKey.PERPS_FUNDING_JOURNAL}_${walletId}_${environment}`;
    }

    saveIfAbsent(
        deposit: PerpsPendingDeposit
    ): Promise<{ deposit: PerpsPendingDeposit; inserted: boolean }> {
        return this.mutate<{ deposit: PerpsPendingDeposit; inserted: boolean }>(contents => {
            const existing = contents.deposits[deposit.operationId];
            if (existing) return { contents, value: { deposit: existing, inserted: false } };
            return {
                contents: {
                    ...contents,
                    deposits: { ...contents.deposits, [deposit.operationId]: deposit }
                },
                value: { deposit, inserted: true }
            };
        });
    }

    /** Applies `change` to the stored deposit and answers the result. */
    update(
        operationId: string,
        change: (deposit: PerpsPendingDeposit) => PerpsPendingDeposit
    ): Promise<PerpsPendingDeposit> {
        return this.mutate(contents => {
            const current = contents.deposits[operationId];
            if (!current) throw new PerpsFundingJournalError('missing', operationId);
            const next = change(current);
            return {
                contents: { ...contents, deposits: { ...contents.deposits, [operationId]: next } },
                value: next
            };
        });
    }

    /** A step signed again under the same payload replaces the earlier one. */
    persistStep(operationId: string, step: PerpsSignedStep): Promise<PerpsPendingDeposit> {
        return this.update(operationId, deposit => {
            const steps = [...deposit.transmission.steps];
            const index = steps.findIndex(known => known.payloadId === step.payloadId);
            if (index >= 0) steps[index] = step;
            else steps.push(step);
            return { ...deposit, transmission: { ...deposit.transmission, steps } };
        });
    }

    async deposit(operationId: string): Promise<PerpsPendingDeposit | undefined> {
        return (await this.read()).deposits[operationId];
    }

    async all(): Promise<PerpsPendingDeposit[]> {
        return Object.values((await this.read()).deposits);
    }

    remove(operationId: string): Promise<void> {
        return this.mutate(contents => {
            if (!contents.deposits[operationId]) return { contents, value: undefined };
            const { [operationId]: _removed, ...deposits } = contents.deposits;
            return { contents: { ...contents, deposits }, value: undefined };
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
        if (!isRecord(root) || !isRecord(root.deposits)) {
            await keepUnreadablePerpsJournal(this.storage, this.walletId, this.key, stored);
            await this.storage.delete(this.key);
            return empty();
        }
        if (typeof root.version === 'number' && root.version > CURRENT_VERSION) {
            throw new PerpsFundingJournalError('newerVersion', String(root.version));
        }
        return {
            version: CURRENT_VERSION,
            deposits: Object.fromEntries(
                Object.entries(root.deposits).filter(
                    (entry): entry is [string, PerpsPendingDeposit] => isDeposit(entry[1])
                )
            )
        };
    }
}
