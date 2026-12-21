import type { LighterSignedTx } from '@tonkeeper/chainkit';
import BigNumber from 'bignumber.js';
import { v4 as uuidv4 } from 'uuid';

import { loadChainkit } from '../../../chains/chainkitLoader';
import type { IStorage } from '../../../Storage';
import { getPerpsAccountState } from '../perpsAccount';
import { activatePerpsAccount } from '../perpsAccountActivation';
import { perpsTradingSession } from '../perpsAccountSession';
import { readPerpsStoredAccountIndex } from '../perpsWalletData';
import { PerpsApi, PerpsApiError, toPerpsApiError } from '../perpsApi';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import { loadPerpetual, perpsTradingKey } from '../perpsTradingKey';
import { perpsServerClock } from '../trading/perpsServerClock';
import { PerpsSubmitLane, perpsSubmitLane } from '../trading/perpsSubmitLane';
import { PerpsTradingError } from '../trading/perpsTradingError';
import type { PerpsAccountSession } from '../trading/perpsTradingSubmit';
import { MultichainWalletAuthHeadersSource } from '../../chainkit/multichainApiAuth';
import { PERPS_GATEWAY_MINIMUM_USDC_UNITS, PERPS_USDC_DECIMALS } from './perpsFundingAmount';
import {
    PERPS_WITHDRAW_RESIGN_REQUIRED,
    PerpsPendingWithdrawal,
    PerpsWithdrawJournal,
    PerpsWithdrawSignedStep,
    PerpsWithdrawStage
} from './perpsWithdrawJournal';
import {
    isAcceptablePerpsWithdrawRenewal,
    PERPS_LIGHTER_PERPS_ROUTE,
    PERPS_LIGHTER_USDC_ASSET_INDEX,
    perpsWithdrawDebitUnits,
    PerpsWithdrawQuote,
    PerpsWithdrawQuoteError,
    quotePerpsWithdrawal
} from './perpsWithdrawQuote';

const LIGHTER_TRANSFER_TX_TYPE = 12;
/** Left for signing and sending; a quote closer to its end is renewed first. */
const QUOTE_RENEWAL_LEAD_MS = 10_000;
/** Past its expiry by this much on the server clock, a signed transfer can no longer land. */
const STEP_EXPIRY_GRACE_MS = 60_000;

export type PerpsWithdrawServiceErrorKind =
    | 'accountUnavailable'
    | 'belowMinimum'
    | 'insufficientBalance'
    /** A previous withdrawal may still be on its way. */
    | 'inFlight'
    | 'paymentInProgress'
    | 'quoteExpired'
    /** The signed contract list names no relay account to pay out through. */
    | 'noRelayAccount'
    /** Refused by the backend before it was sent: nothing left the balance. */
    | 'notSent'
    | 'refused'
    | 'rateLimited'
    /** The send has no answer: the withdrawal may be on its way, and it is followed, not sent again. */
    | 'sendUnknown';

export class PerpsWithdrawServiceError extends Error {
    constructor(readonly kind: PerpsWithdrawServiceErrorKind, detail?: string) {
        super(`perps withdraw: ${kind}${detail ? ` (${detail})` : ''}`);
        this.name = 'PerpsWithdrawServiceError';
    }
}

/** What the confirmation states, and what `pay` is then bound to. */
export interface PerpsWithdrawReview {
    readonly quote: PerpsWithdrawQuote;
    readonly destinationSymbol: string;
    readonly destinationDecimals: number;
}

const relayAccountsOf = (security: PerpsSecurityConfig | undefined): ReadonlySet<number> => {
    const accounts = security?.relayLighterAccounts;
    if (!accounts || accounts.size === 0) throw new PerpsWithdrawServiceError('noRelayAccount');
    return accounts;
};

/**
 * Prices a withdrawal of `budgetUnits` from the perps account to `recipient`
 * and checks the answer. Nothing is written or unlocked, so it can be
 * repeated while the confirmation is open.
 */
export const reviewPerpsWithdrawal = async (
    api: PerpsApi,
    args: {
        destinationAssetId: string;
        destinationSymbol: string;
        destinationDecimals: number;
        recipient: string;
        budgetUnits: bigint;
        accountIndex: bigint;
        security: PerpsSecurityConfig | undefined;
    },
    signal?: AbortSignal
): Promise<PerpsWithdrawReview> => {
    if (args.budgetUnits < PERPS_GATEWAY_MINIMUM_USDC_UNITS) {
        throw new PerpsWithdrawServiceError('belowMinimum');
    }
    const quote = await quotePerpsWithdrawal(
        api,
        {
            destinationAssetId: args.destinationAssetId,
            recipient: args.recipient,
            budgetUnits: args.budgetUnits,
            accountIndex: args.accountIndex,
            relayAccounts: relayAccountsOf(args.security)
        },
        signal
    );
    return {
        quote,
        destinationSymbol: args.destinationSymbol,
        destinationDecimals: args.destinationDecimals
    };
};

const paying = new Set<string>();

/** A withdrawal being signed or sent drives its own record; recovery leaves it alone. */
export const isPerpsWithdrawPaying = (walletId: string): boolean => paying.has(walletId);

export const perpsWithdrawalLane = (
    api: PerpsApi,
    walletId: string,
    withdrawal: Pick<PerpsPendingWithdrawal, 'accountIndex' | 'apiKeyIndex'>
): PerpsSubmitLane =>
    perpsSubmitLane({
        walletId,
        accountIndex: BigInt(withdrawal.accountIndex),
        apiKeyIndex: withdrawal.apiKeyIndex,
        api
    });

export const readPerpsNextNonce = async (
    api: PerpsApi,
    apiKeyIndex: number
): Promise<{ accountIndex: bigint; nonce: bigint }> => {
    const next = await api.transactions.getNextNonce({ apiKeyIndex }).catch(async e => {
        throw await toPerpsApiError(e);
    });
    if (!Number.isSafeInteger(next.nonce) || next.nonce < 0) {
        throw new PerpsTradingError('validation', 'nonce response is not a valid nonce');
    }
    return { accountIndex: BigInt(next.accountIndex), nonce: BigInt(next.nonce) };
};

/**
 * Past its nonce the transfer can no longer land, but that is no proof it
 * did: trades on the same key take nonces too.
 */
export const perpsWithdrawNoncePassed = (
    withdrawal: PerpsPendingWithdrawal,
    next: { accountIndex: bigint; nonce: bigint }
): boolean =>
    withdrawal.step !== undefined &&
    next.accountIndex === BigInt(withdrawal.accountIndex) &&
    next.nonce > BigInt(withdrawal.step.nonce);

/** Past its expiry on a server clock this device trusts, the transfer can no longer land. */
export const perpsWithdrawStepExpired = (
    withdrawal: PerpsPendingWithdrawal,
    deviceNowMs: number = Date.now()
): boolean => {
    const serverNowMs = perpsServerClock.trustedServerNowMs(deviceNowMs);
    return (
        withdrawal.step !== undefined &&
        serverNowMs !== undefined &&
        serverNowMs > withdrawal.step.expiresAtMs + STEP_EXPIRY_GRACE_MS
    );
};

/** The account reports its balance with more precision than USDC carries. */
const usdcUnitsOfBalance = (balance: string): bigint => {
    const units = new BigNumber(balance)
        .shiftedBy(PERPS_USDC_DECIMALS)
        .integerValue(BigNumber.ROUND_DOWN);
    return units.isFinite() && units.gt(0) ? BigInt(units.toFixed(0)) : 0n;
};

const holdsUnsettledTransfer = (withdrawal: PerpsPendingWithdrawal): boolean =>
    withdrawal.stage === 'signed' ||
    withdrawal.stage === 'sending' ||
    withdrawal.stage === 'unknown';

/**
 * A new withdrawal waits while an earlier transfer may still use its nonce:
 * the venue reports the next nonce before anything is signed.
 */
const ensureNothingInFlight = async (
    api: PerpsApi,
    own: readonly PerpsPendingWithdrawal[]
): Promise<void> => {
    for (const withdrawal of own.filter(holdsUnsettledTransfer)) {
        if (!withdrawal.step || perpsWithdrawStepExpired(withdrawal)) continue;
        const next = await readPerpsNextNonce(api, withdrawal.apiKeyIndex);
        if (!perpsWithdrawNoncePassed(withdrawal, next)) {
            throw new PerpsWithdrawServiceError('inFlight');
        }
    }
};

const signingSession = async (args: {
    api: PerpsApi;
    storage: IStorage;
    wallet: MultichainWalletAuthHeadersSource;
    mnemonic: string[];
}): Promise<{ session: PerpsAccountSession; tradingKeyHex: string; available?: string }> => {
    const { walletId } = args.wallet;
    const tradingKeyHex = await perpsTradingKey({
        walletId,
        mnemonic: async () => args.mnemonic
    });
    const state = await getPerpsAccountState(args.wallet);
    const available = state.kind === 'active' ? state.availableBalance : undefined;
    const known = await perpsTradingSession(
        state,
        tradingKeyHex,
        await readPerpsStoredAccountIndex(args.storage, walletId)
    );
    if (known) return { session: known, tradingKeyHex, available };
    // A deposit creates the account without a key; the seed open for the
    // withdrawal registers it, so the password is asked for once.
    const activation = await activatePerpsAccount({
        api: args.api,
        storage: args.storage,
        walletId,
        mnemonic: args.mnemonic
    });
    if (activation.kind !== 'active') throw new PerpsWithdrawServiceError('accountUnavailable');
    return { session: activation.session, tradingKeyHex, available };
};

/**
 * The quote on screen may lapse while the password is typed: a renewed one
 * is signed in its place when it pays out about what was shown and debits no
 * more, otherwise the user reviews again. A quote already used by a sent
 * attempt is always renewed, so two withdrawals settle apart.
 */
const signableQuote = async (
    api: PerpsApi,
    shown: PerpsWithdrawQuote,
    relayAccounts: ReadonlySet<number>,
    used: boolean
): Promise<PerpsWithdrawQuote> => {
    if (!relayAccounts.has(Number(shown.toAccountIndex))) {
        throw new PerpsWithdrawServiceError('quoteExpired', 'relay account');
    }
    if (!used && shown.expiresAtMs > Date.now() + QUOTE_RENEWAL_LEAD_MS) return shown;
    const renewed = await quotePerpsWithdrawal(api, {
        destinationAssetId: shown.destinationAssetId,
        recipient: shown.recipient,
        budgetUnits: shown.budgetUnits,
        accountIndex: shown.accountIndex,
        relayAccounts
    });
    if (
        renewed.toAccountIndex !== shown.toAccountIndex ||
        renewed.feeUnits > shown.feeUnits ||
        perpsWithdrawDebitUnits(renewed) > perpsWithdrawDebitUnits(shown) ||
        !isAcceptablePerpsWithdrawRenewal(renewed, shown)
    ) {
        throw new PerpsWithdrawServiceError('quoteExpired', 'renewal');
    }
    return renewed;
};

const numberField = (txInfo: string, key: string): string | undefined =>
    new RegExp(`"${key}"\\s*:\\s*(-?\\d+)`).exec(txInfo)?.[1];

const memoBytes = (txInfo: string): string | undefined => {
    const list = /"Memo"\s*:\s*\[([^\]]*)\]/.exec(txInfo)?.[1];
    if (list === undefined) return undefined;
    return list
        .split(',')
        .map(byte => Number(byte.trim()).toString(16).padStart(2, '0'))
        .join('');
};

/** The signer's output is read back against the checked quote before anything is sent. */
const checkSignedTransfer = (
    signed: LighterSignedTx,
    expected: {
        session: PerpsAccountSession;
        quote: PerpsWithdrawQuote;
        nonce: bigint;
        expiresAtMs: number;
    }
): void => {
    const { txInfo } = signed;
    const { session, quote } = expected;
    const matches =
        signed.txType === LIGHTER_TRANSFER_TX_TYPE &&
        numberField(txInfo, 'FromAccountIndex') === session.accountIndex.toString() &&
        numberField(txInfo, 'ApiKeyIndex') === String(session.apiKeyIndex) &&
        numberField(txInfo, 'ToAccountIndex') === quote.toAccountIndex.toString() &&
        numberField(txInfo, 'AssetIndex') === String(PERPS_LIGHTER_USDC_ASSET_INDEX) &&
        numberField(txInfo, 'FromRouteType') === String(PERPS_LIGHTER_PERPS_ROUTE) &&
        numberField(txInfo, 'ToRouteType') === String(PERPS_LIGHTER_PERPS_ROUTE) &&
        numberField(txInfo, 'Amount') === quote.transferUnits.toString() &&
        numberField(txInfo, 'USDCFee') === quote.feeUnits.toString() &&
        numberField(txInfo, 'Nonce') === expected.nonce.toString() &&
        numberField(txInfo, 'ExpiredAt') === String(expected.expiresAtMs) &&
        memoBytes(txInfo) === quote.memoHex &&
        /"L1Sig"\s*:\s*"[^"]+"/.test(txInfo) &&
        signed.txHash.length > 0;
    if (!matches) {
        throw new PerpsTradingError(
            'protocolFailure',
            'signed transfer differs from the checked quote'
        );
    }
};

const apiErrorOf = (e: unknown): PerpsApiError | undefined => {
    if (e instanceof PerpsApiError) return e;
    if (e instanceof PerpsTradingError && e.cause instanceof PerpsApiError) return e.cause;
    return undefined;
};

/** The send may have reached the venue: a transport failure, a server error or an answer that does not match. */
const isAmbiguousSendFailure = (error: PerpsApiError | undefined): boolean => {
    if (!error) return true;
    if (error.isWithdrawalRateLimited) return false;
    return error.isTransport || error.retryable || (error.httpStatus ?? 0) >= 500;
};

/**
 * Signs and sends a reviewed withdrawal: one Lighter transfer to the relay,
 * signed with the trading key and the wallet's owner key. The withdrawal is
 * written before the transfer is signed and the signed transfer before it
 * is posted, so nothing is ever signed twice for one confirm, and a send
 * without an answer is followed by its execution id rather than sent again.
 * Answers the withdrawal's operation id.
 */
export const payPerpsWithdrawal = async (args: {
    api: PerpsApi;
    storage: IStorage;
    wallet: MultichainWalletAuthHeadersSource;
    journal: PerpsWithdrawJournal;
    mnemonic: string[];
    review: PerpsWithdrawReview;
    security: PerpsSecurityConfig | undefined;
}): Promise<string> => {
    const { api, journal, review } = args;
    const { walletId } = args.wallet;
    if (paying.has(walletId)) throw new PerpsWithdrawServiceError('paymentInProgress');
    paying.add(walletId);
    try {
        const relayAccounts = relayAccountsOf(args.security);
        const own = (await journal.all()).filter(w => w.walletId === walletId);
        await ensureNothingInFlight(api, own);
        for (const stale of own.filter(w => w.stage === 'reviewed')) {
            await journal.remove(stale.operationId, 'reviewed');
        }

        const signer = await signingSession({
            api,
            storage: args.storage,
            wallet: args.wallet,
            mnemonic: args.mnemonic
        });
        if (signer.session.accountIndex !== review.quote.accountIndex) {
            throw new PerpsWithdrawServiceError('accountUnavailable');
        }
        if (
            signer.available !== undefined &&
            review.quote.budgetUnits > usdcUnitsOfBalance(signer.available)
        ) {
            throw new PerpsWithdrawServiceError('insufficientBalance');
        }
        const used = own.some(w => w.quoteId === review.quote.quoteId && w.stage !== 'reviewed');
        const quote = await signableQuote(api, review.quote, relayAccounts, used).catch(e => {
            if (e instanceof PerpsWithdrawQuoteError && e.kind === 'expired') {
                throw new PerpsWithdrawServiceError('quoteExpired');
            }
            throw e;
        });

        const nowMs = Date.now();
        const recorded = await journal.insert({
            operationId: uuidv4(),
            walletId,
            createdAtMillis: nowMs,
            updatedAtMillis: nowMs,
            stage: 'reviewed',
            accountIndex: signer.session.accountIndex.toString(),
            apiKeyIndex: signer.session.apiKeyIndex,
            debitUnits: perpsWithdrawDebitUnits(quote).toString(),
            feeUnits: quote.feeUnits.toString(),
            destinationAssetId: quote.destinationAssetId,
            destinationSymbol: review.destinationSymbol,
            destinationDecimals: review.destinationDecimals,
            recipient: quote.recipient,
            quoteId: quote.quoteId,
            executionId: quote.executionId,
            quoteExpiresAtMs: quote.expiresAtMs,
            minimumOutputUnits: quote.minimumOutputUnits.toString(),
            estimatedDurationSeconds: quote.estimatedDurationSeconds
        });

        const lane = perpsWithdrawalLane(api, walletId, recorded);
        await lane.run(() =>
            signAndSend({
                journal,
                lane,
                withdrawal: recorded,
                quote,
                session: signer.session,
                tradingKeyHex: signer.tradingKeyHex,
                mnemonic: args.mnemonic
            })
        );
        return recorded.operationId;
    } finally {
        paying.delete(walletId);
    }
};

const signAndSend = async (args: {
    journal: PerpsWithdrawJournal;
    lane: PerpsSubmitLane;
    withdrawal: PerpsPendingWithdrawal;
    quote: PerpsWithdrawQuote;
    session: PerpsAccountSession;
    tradingKeyHex: string;
    mnemonic: string[];
}): Promise<void> => {
    const { journal, lane, quote, session } = args;
    const { operationId } = args.withdrawal;
    let step: PerpsWithdrawSignedStep;
    try {
        const [kit, perpetual] = await Promise.all([loadChainkit(), loadPerpetual()]);
        // Everything that can refuse runs before a nonce is taken: one taken
        // and never sent leaves a gap the venue refuses the next transaction for.
        const owner = perpetual.account.keySource(
            kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '))
        );
        const txClient = perpetual.newTxClient(
            args.tradingKeyHex,
            session.accountIndex,
            session.apiKeyIndex,
            kit.Perpetual.Companion.lighterChainId
        );
        if (quote.expiresAtMs <= Date.now()) throw new PerpsWithdrawServiceError('quoteExpired');
        await perpsServerClock.sync();
        // The same account trades and withdraws on other devices too.
        await lane.resyncNonce();
        const nonce = await lane.nextNonce();
        try {
            const expiresAtMs =
                perpsServerClock.signingNowMs() +
                Number(kit.Perpetual.Companion.lighterDefaultTxExpiryMs);
            const signed = await txClient.transfer(
                quote.toAccountIndex,
                PERPS_LIGHTER_USDC_ASSET_INDEX,
                PERPS_LIGHTER_PERPS_ROUTE,
                PERPS_LIGHTER_PERPS_ROUTE,
                quote.transferUnits,
                quote.feeUnits,
                quote.memoHex,
                nonce,
                BigInt(expiresAtMs),
                owner
            );
            checkSignedTransfer(signed, { session, quote, nonce, expiresAtMs });
            if (quote.expiresAtMs <= Date.now()) {
                throw new PerpsWithdrawServiceError('quoteExpired');
            }
            step = {
                nonce: nonce.toString(),
                expiresAtMs,
                txType: signed.txType,
                txInfo: signed.txInfo,
                txHash: signed.txHash
            };
        } catch (e) {
            await lane.resyncNonce().catch(() => undefined);
            throw e;
        }
    } catch (e) {
        await journal.remove(operationId).catch(() => undefined);
        throw e;
    }

    const stageAs = (stage: PerpsWithdrawStage, failureReason?: string, seen = false) =>
        journal.update(operationId, stored => ({
            ...stored,
            stage,
            step,
            failureReason,
            seenAtMillis: seen ? Date.now() : stored.seenAtMillis
        }));

    try {
        await stageAs('signed');
        await stageAs('sending');
    } catch (e) {
        // Not posted: the nonce it took is free again.
        await lane.resyncNonce().catch(() => undefined);
        throw e;
    }
    try {
        await lane.send(step.txType, step.txInfo, step.txHash, BigInt(step.nonce), operationId);
    } catch (e) {
        const error = apiErrorOf(e);
        if (error?.isResignRequired) {
            lane.forgetNonce();
            const recorded = await stageAs('unknown', PERPS_WITHDRAW_RESIGN_REQUIRED).then(
                () => true,
                () => false
            );
            // Unrecorded, the refusal leaves the withdrawal stored as sending, to be followed.
            throw new PerpsWithdrawServiceError(recorded ? 'notSent' : 'sendUnknown');
        }
        if (!isAmbiguousSendFailure(error)) {
            // Refused outright, so its nonce was never used.
            await lane.resyncNonce().catch(() => undefined);
            // The confirmation says so itself, so the outcome is already seen.
            await stageAs('rejected', error?.reason ?? error?.code ?? 'refused', true).catch(
                () => undefined
            );
            throw new PerpsWithdrawServiceError(
                error?.isWithdrawalRateLimited ? 'rateLimited' : 'refused'
            );
        }
        await stageAs('unknown').catch(() => undefined);
        throw new PerpsWithdrawServiceError('sendUnknown');
    }
    await stageAs('accepted').catch(() => undefined);
};
