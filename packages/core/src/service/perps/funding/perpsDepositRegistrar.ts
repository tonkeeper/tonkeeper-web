import type { Deposit } from '../../../perpsApiGenerated';
import { PerpsApi, PerpsApiError, toPerpsApiError } from '../perpsApi';
import {
    depositMainPayloadId,
    depositRegistrationBody,
    PerpsDepositRegistration,
    PerpsDepositStage,
    PerpsFundingJournal,
    PerpsPendingDeposit
} from './perpsFundingJournal';

export type PerpsDepositRegistrationErrorKind =
    | 'unexpectedStage'
    | 'missingRegistration'
    | 'missingDepositId'
    | 'mismatchedDeposit'
    /** The backend would not record the deposit while another one creates the account, and it was not broadcast. */
    | 'accountCreationPending';

export class PerpsDepositRegistrationError extends Error {
    constructor(readonly kind: PerpsDepositRegistrationErrorKind, operationId: string) {
        super(`perps deposit registration: ${kind} (${operationId})`);
        this.name = 'PerpsDepositRegistrationError';
    }
}

const openDeposit = async (api: PerpsApi, registration: PerpsDepositRegistration) => {
    try {
        return await api.funding.openDeposit({ openDepositRequest: registration });
    } catch (e) {
        throw await toPerpsApiError(e);
    }
};

const validated = (
    response: Deposit,
    deposit: PerpsPendingDeposit,
    expectedDepositId?: string
): Deposit & { depositId: string } => {
    const depositId = response.depositId?.trim();
    if (!depositId) {
        throw new PerpsDepositRegistrationError('missingDepositId', deposit.operationId);
    }
    const expectedHash = deposit.registration?.l1TxHash;
    if (
        (expectedDepositId !== undefined && depositId !== expectedDepositId) ||
        (expectedHash &&
            response.l1TxHash &&
            response.l1TxHash.toLowerCase() !== expectedHash.toLowerCase())
    ) {
        throw new PerpsDepositRegistrationError('mismatchedDeposit', deposit.operationId);
    }
    return { ...response, depositId };
};

const stageFor = (record: Deposit, whenPending: PerpsDepositStage): PerpsDepositStage => {
    switch (record.status) {
        case 'credited':
            return 'credited';
        case 'unfunded':
        case 'expired':
            return 'unconfirmed';
        case 'failed':
            return 'failed';
        case 'refunded':
            return 'refunded';
        default:
            return whenPending;
    }
};

/**
 * Credited without an amount happens: the only signal was an account
 * appearing. The declared amount must not take its place.
 */
const applied = (record: Deposit, deposit: PerpsPendingDeposit): PerpsPendingDeposit => ({
    ...deposit,
    pendingStep:
        record.status === 'pending' && record.pendingStep
            ? record.pendingStep
            : deposit.pendingStep,
    creditedAmount: record.creditedAmount ?? deposit.creditedAmount,
    accountIndex: record.accountIndex ?? deposit.accountIndex
});

/** Nothing of a payment that never went out is kept; one whose approval did is failed. */
const drop = async (
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit,
    reason: string | undefined
): Promise<void> => {
    if (!deposit.transmission.steps.some(step => step.broadcastAttempted)) {
        await journal.remove(deposit.operationId);
        return;
    }
    await journal.update(deposit.operationId, stored => ({
        ...stored,
        stage: 'failed',
        failureReason: reason
    }));
};

/**
 * Records a deposit whose main payload has not gone out. `address_not_bound`
 * keeps the payment for a retry after binding; other 409 refusals drop it.
 * Any other failure defers the record until after the broadcast: a deposit is
 * credited recorded or not.
 */
export const recordDepositBeforeBroadcast = async (
    api: PerpsApi,
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit
): Promise<PerpsPendingDeposit> => {
    const registration = depositRegistrationBody(deposit);
    const mainId = depositMainPayloadId(deposit);
    const mainAttempted = deposit.transmission.steps.some(
        step => step.payloadId === mainId && step.broadcastAttempted
    );
    if (deposit.stage !== 'sourcePending' || deposit.depositId || !registration || mainAttempted) {
        return deposit;
    }
    let record: Deposit & { depositId: string };
    try {
        record = validated(await openDeposit(api, registration), deposit);
    } catch (e) {
        if (e instanceof PerpsApiError && e.isAddressNotBound) throw e;
        if (e instanceof PerpsApiError && e.isAccountCreationPending) {
            await drop(journal, deposit, 'account_creation_pending');
            throw new PerpsDepositRegistrationError('accountCreationPending', deposit.operationId);
        }
        if (e instanceof PerpsApiError && e.isConflict) {
            await drop(journal, deposit, e.reason ?? e.code);
            throw e;
        }
        return deposit;
    }
    return journal.update(deposit.operationId, stored => ({
        ...applied(record, stored),
        registration,
        depositId: record.depositId
    }));
};

/**
 * Posts the stored body with the source transaction known by now. A failure
 * throws and leaves the stage where a later retry finds it.
 */
export const registerDeposit = async (
    api: PerpsApi,
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit
): Promise<PerpsPendingDeposit> => {
    if (deposit.stage !== 'registrationPending') {
        throw new PerpsDepositRegistrationError('unexpectedStage', deposit.operationId);
    }
    const registration = depositRegistrationBody(deposit);
    if (!registration) {
        throw new PerpsDepositRegistrationError('missingRegistration', deposit.operationId);
    }
    const record = validated(await openDeposit(api, registration), deposit);
    return journal.update(deposit.operationId, stored => ({
        ...applied(record, stored),
        registration,
        // The same transaction may already have a record under another operation id.
        depositId: record.depositId,
        stage: stageFor(record, 'registeredPending')
    }));
};

/**
 * Tells the backend the source transaction of a deposit it already follows,
 * once the wallet knows the hash: the same record, posted again. Answers the
 * deposit unchanged when there is nothing new to name. A body the backend
 * rejects ends the naming; any other failure leaves it for the next pass.
 */
export const nameDepositSourceTransaction = async (
    api: PerpsApi,
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit
): Promise<PerpsPendingDeposit> => {
    const registration = depositRegistrationBody(deposit);
    const { depositId } = deposit;
    if (
        deposit.stage !== 'registeredPending' ||
        !depositId ||
        !registration ||
        registration.sourceTxHash === deposit.registration?.sourceTxHash
    ) {
        return deposit;
    }
    try {
        const record = validated(await openDeposit(api, registration), deposit, depositId);
        return await journal.update(deposit.operationId, stored => ({
            ...applied(record, stored),
            registration,
            stage: stageFor(record, stored.stage)
        }));
    } catch (e) {
        if (!(e instanceof PerpsApiError) || e.httpStatus !== 400) return deposit;
        return journal.update(deposit.operationId, stored => ({ ...stored, registration }));
    }
};

/** Reads how the backend sees a recorded deposit. It moves no money. */
export const refreshDeposit = async (
    api: PerpsApi,
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit
): Promise<PerpsPendingDeposit> => {
    const { depositId } = deposit;
    if (!depositId) {
        throw new PerpsDepositRegistrationError('missingDepositId', deposit.operationId);
    }
    if (deposit.stage !== 'registeredPending') {
        throw new PerpsDepositRegistrationError('unexpectedStage', deposit.operationId);
    }
    let response: Deposit;
    try {
        response = await api.funding.getDeposit({ depositId });
    } catch (e) {
        throw await toPerpsApiError(e);
    }
    const record = validated(response, deposit, depositId);
    return journal.update(deposit.operationId, stored => ({
        ...applied(record, stored),
        stage: stageFor(record, stored.stage)
    }));
};
