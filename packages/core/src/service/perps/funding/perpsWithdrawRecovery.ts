import { FundingStatus, FundingStatusStatusEnum } from '../../../perpsApiGenerated';
import { PerpsApi, toPerpsApiError } from '../perpsApi';
import {
    PERPS_WITHDRAW_RESIGN_REQUIRED,
    PerpsPendingWithdrawal,
    PerpsWithdrawJournal,
    withdrawalIsClosed,
    withdrawalIsInFlight
} from './perpsWithdrawJournal';
import {
    isPerpsWithdrawPaying,
    perpsWithdrawNoncePassed,
    perpsWithdrawStepExpired,
    readPerpsNextNonce
} from './perpsWithdrawService';

/** Past this, a withdrawal nobody can confirm is kept as evidence and no longer polled. */
export const PERPS_WITHDRAW_VERDICT_WINDOW_MS = 3 * 60 * 60 * 1000;
const CLOSED_RETENTION_MS = 24 * 60 * 60 * 1000;
/** A signed transfer not marked as posted this long after its last write was never posted. */
const UNPOSTED_AFTER_MS = 60_000;
const FIRST_POLL_MS = 5_000;
const SLOWEST_POLL_MS = 30_000;

/**
 * When to look at the withdrawals again: every 5 s for a new one, slowing
 * to 30 s as it ages. `undefined` when nothing is in flight.
 */
export const perpsWithdrawPollDelayMs = (
    withdrawals: readonly PerpsPendingWithdrawal[],
    nowMs: number = Date.now()
): number | undefined => {
    const watched = withdrawals.filter(withdrawalIsInFlight);
    if (watched.length === 0) return undefined;
    const youngestMs = Math.min(...watched.map(w => nowMs - w.createdAtMillis));
    // Twelve polls a minute for the first minute, then one step slower each minute.
    const delay = FIRST_POLL_MS * (1 + Math.floor(Math.max(youngestMs, 0) / 60_000));
    return Math.min(delay, SLOWEST_POLL_MS);
};

/**
 * The relay's final word, or `undefined` while it has none. A 404 is no
 * word yet: the relay may not have seen the transfer.
 */
const relayVerdict = async (
    api: PerpsApi,
    executionId: string
): Promise<FundingStatus | undefined> => {
    let status: FundingStatus;
    try {
        status = await api.funding.getFundingStatus({ executionId });
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (error.isNotFound) return undefined;
        throw error;
    }
    if (status.executionId !== executionId) {
        throw new Error('perps withdraw status belongs to another execution');
    }
    const final: string[] = [
        FundingStatusStatusEnum.Success,
        FundingStatusStatusEnum.Failure,
        FundingStatusStatusEnum.Refund
    ];
    return final.includes(status.status) ? status : undefined;
};

const advance = async (
    api: PerpsApi,
    journal: PerpsWithdrawJournal,
    withdrawal: PerpsPendingWithdrawal,
    nowMs: number
): Promise<void> => {
    const { operationId } = withdrawal;
    const close = (stage: 'rejected' | 'unconfirmed', reason: string) =>
        journal.update(operationId, stored => ({
            ...stored,
            stage,
            // A refusal keeps its reason, so it still reads as not sent.
            failureReason:
                stored.failureReason === PERPS_WITHDRAW_RESIGN_REQUIRED
                    ? stored.failureReason
                    : reason
        }));

    switch (withdrawal.stage) {
        case 'reviewed':
            // Nothing was signed yet; the quote it was bound to is gone.
            if (withdrawal.quoteExpiresAtMs < nowMs) await journal.remove(operationId);
            return;
        case 'signed':
            if (nowMs - withdrawal.updatedAtMillis > UNPOSTED_AFTER_MS) {
                await journal.remove(operationId);
            }
            return;
        case 'sending':
        case 'unknown':
        case 'accepted': {
            const verdict = await relayVerdict(api, withdrawal.executionId);
            if (verdict) {
                await journal.update(operationId, stored => ({
                    ...stored,
                    stage:
                        verdict.status === FundingStatusStatusEnum.Success ? 'settled' : 'rejected',
                    l1TxHash: verdict.txHashes?.[0],
                    failureReason:
                        verdict.status === FundingStatusStatusEnum.Success
                            ? undefined
                            : verdict.details ?? verdict.status
                }));
                return;
            }
            // Expired with its nonce unused, the transfer never ran and never will.
            if (withdrawal.stage !== 'accepted' && perpsWithdrawStepExpired(withdrawal, nowMs)) {
                const next = await readPerpsNextNonce(api, withdrawal.apiKeyIndex);
                if (
                    next.accountIndex === BigInt(withdrawal.accountIndex) &&
                    !perpsWithdrawNoncePassed(withdrawal, next)
                ) {
                    await close('rejected', 'expired');
                    return;
                }
            }
            if (nowMs - withdrawal.createdAtMillis >= PERPS_WITHDRAW_VERDICT_WINDOW_MS) {
                await close(
                    'unconfirmed',
                    withdrawal.stage === 'accepted' ? 'l1_unverified' : 'l2_unverified'
                );
            }
            return;
        }
        default:
    }
};

/**
 * One pass over a wallet's withdrawals: reads the relay's status of each
 * transfer that may be on its way, closes what can no longer land, and
 * drops records that were never sent. It signs nothing and never posts a
 * transfer again. Answers the withdrawals as they stand after the pass.
 */
export const recoverPerpsWithdrawals = async (args: {
    api: PerpsApi;
    journal: PerpsWithdrawJournal;
    walletId: string;
}): Promise<PerpsPendingWithdrawal[]> => {
    const { api, journal, walletId } = args;
    const own = async () => (await journal.all()).filter(w => w.walletId === walletId);
    if (!isPerpsWithdrawPaying(walletId)) {
        const nowMs = Date.now();
        for (const withdrawal of await own()) {
            if (withdrawalIsClosed(withdrawal)) {
                const closedLongAgo = nowMs - withdrawal.createdAtMillis > CLOSED_RETENTION_MS;
                // Kept while its quote is valid: the record is what marks that quote as
                // used, so a retry renews it instead of signing the same execution again.
                const quoteSpent = nowMs > withdrawal.quoteExpiresAtMs;
                if ((withdrawal.seenAtMillis !== undefined && quoteSpent) || closedLongAgo) {
                    await journal.remove(withdrawal.operationId);
                }
            } else {
                // A failed read stays where the next pass finds it.
                await advance(api, journal, withdrawal, nowMs).catch(() => undefined);
            }
        }
    }
    return own();
};

/** Records that the user saw how the withdrawal ended; the next pass drops it. */
export const markPerpsWithdrawalSeen = (
    journal: PerpsWithdrawJournal,
    operationId: string
): Promise<void> =>
    journal
        .update(operationId, stored => ({ ...stored, seenAtMillis: Date.now() }))
        .then(() => undefined)
        .catch(() => undefined);
