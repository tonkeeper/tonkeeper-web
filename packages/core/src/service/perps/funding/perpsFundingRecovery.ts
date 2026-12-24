import { PerpsApi } from '../perpsApi';
import { perpsServerClock } from '../trading/perpsServerClock';
import {
    nameDepositSourceTransaction,
    refreshDeposit,
    registerDeposit
} from './perpsDepositRegistrar';
import { finishDepositRegistration, isPerpsDepositPaying } from './perpsDepositService';
import {
    depositIsClosed,
    depositIsInFlight,
    depositMainPayloadId,
    PerpsFundingJournal,
    PerpsPendingDeposit
} from './perpsFundingJournal';
import { rebroadcastPerpsSteps } from './perpsOperationSender';

const CLOSED_RETENTION_MS = 24 * 60 * 60 * 1000;
const FIRST_POLL_MS = 5_000;
const SLOWEST_POLL_MS = 30_000;

/**
 * When to look at the deposits again: every 5 s for a new deposit, slowing to
 * 30 s as it ages. `undefined` when nothing is in flight. There is no cut-off
 * here: the backend closes every record it follows, which ends the polling.
 */
export const perpsDepositPollDelayMs = (
    deposits: readonly PerpsPendingDeposit[],
    nowMs: number = Date.now()
): number | undefined => {
    const watched = deposits.filter(depositIsInFlight);
    if (watched.length === 0) return undefined;
    const youngestMs = Math.min(...watched.map(deposit => nowMs - deposit.createdAtMillis));
    // Twelve polls a minute for the first minute, then one step slower each minute.
    const delay = FIRST_POLL_MS * (1 + Math.floor(Math.max(youngestMs, 0) / 60_000));
    return Math.min(delay, SLOWEST_POLL_MS);
};

const advance = async (
    api: PerpsApi,
    journal: PerpsFundingJournal,
    deposit: PerpsPendingDeposit,
    nowMs: number
): Promise<void> => {
    switch (deposit.stage) {
        case 'registrationPending':
            await registerDeposit(api, journal, deposit);
            return;
        case 'registeredPending': {
            const named = await nameDepositSourceTransaction(api, journal, deposit);
            if (named === deposit) await refreshDeposit(api, journal, deposit);
            return;
        }
        case 'needsAuthorization':
            await finishDepositRegistration({ api, journal }, deposit);
            return;
        case 'sourcePending': {
            const { transmission } = deposit;
            const { steps, expiresAtMs } = transmission;
            const mainId = depositMainPayloadId(deposit);
            const main = steps.find(step => step.payloadId === mainId);
            // A reload cut the broadcast short. While the quote holds, the
            // signed bytes go out again; they cannot pay twice.
            if (
                main?.broadcastAttempted &&
                !main.acknowledged &&
                !main.relayed &&
                expiresAtMs > nowMs
            ) {
                await rebroadcastPerpsSteps({
                    operationId: transmission.operationId,
                    payloadsJson: transmission.payloadsJson,
                    source: transmission.source,
                    expiresAtMs,
                    saved: steps,
                    persist: step =>
                        journal.persistStep(deposit.operationId, step).then(() => undefined),
                    now: () => perpsServerClock.serverNowMs()
                });
                const sent = await journal.deposit(deposit.operationId);
                if (sent) await finishDepositRegistration({ api, journal }, sent);
                return;
            }
            // The payment may be out, and a reload lost the rest: it is recorded and followed.
            if (main?.broadcastAttempted && (deposit.route === 'crosschainSwap' || main.hash)) {
                await finishDepositRegistration({ api, journal }, deposit);
                return;
            }
            // Signing the rest takes the seed, so an unfinished payment waits
            // for its quote to lapse and is then closed: nothing went out, or
            // only an approval that moves no money.
            if (expiresAtMs > nowMs) return;
            if (steps.some(step => step.broadcastAttempted)) {
                await journal.update(deposit.operationId, stored => ({
                    ...stored,
                    stage: 'failed',
                    failureReason: 'quote_expired'
                }));
            } else {
                await journal.remove(deposit.operationId);
            }
            return;
        }
        default:
    }
};

/**
 * One pass over a wallet's deposits: sends again a payment a reload cut off
 * mid-broadcast, gives the backend the records it still lacks, reads how it
 * sees the recorded ones, and closes payments a reload left unfinished. It
 * signs nothing: what it sends was signed when the user confirmed it. Answers
 * the deposits as they stand after the pass.
 */
export const recoverPerpsDeposits = async (args: {
    api: PerpsApi;
    journal: PerpsFundingJournal;
    walletId: string;
}): Promise<PerpsPendingDeposit[]> => {
    const { api, journal, walletId } = args;
    const nowMs = perpsServerClock.serverNowMs();
    const own = (await journal.all()).filter(deposit => deposit.walletId === walletId);
    // A payment being sent drives its own deposit.
    if (!isPerpsDepositPaying(walletId)) {
        for (const deposit of own) {
            if (depositIsClosed(deposit)) {
                const closedLongAgo = Date.now() - deposit.createdAtMillis > CLOSED_RETENTION_MS;
                if (deposit.seenAtMillis !== undefined || closedLongAgo) {
                    await journal.remove(deposit.operationId);
                }
            } else {
                // A failed step stays where the next pass finds it.
                await advance(api, journal, deposit, nowMs).catch(() => undefined);
            }
        }
    }
    return (await journal.all()).filter(deposit => deposit.walletId === walletId);
};

/** Records that the user saw how the deposit ended; the next pass drops it. */
export const markPerpsDepositSeen = (
    journal: PerpsFundingJournal,
    operationId: string
): Promise<void> =>
    journal
        .update(operationId, stored => ({ ...stored, seenAtMillis: Date.now() }))
        .then(() => undefined)
        .catch(() => undefined);
