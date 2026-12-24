import { v4 as uuidv4 } from 'uuid';

import { bindPerpsAccount, signPerpsAccountBinding } from '../perpsAccountBind';
import { PerpsApi, toPerpsApiError } from '../perpsApi';
import { perpsServerClock } from '../trading/perpsServerClock';
import type { DepositQuoteRequest } from '../../../perpsApiGenerated';
import { ChainKitNetwork } from '../../chainkit/chainKitClient';
import { EvmGaslessError } from '../../evm-gasless/evmGaslessRelayer';
import {
    PerpsBatteryRelayError,
    perpsDepositBatteryRoute,
    PerpsDepositRelayRoute,
    perpsDepositRelayCalls
} from './perpsDepositFeeMethod';
import { checkPerpsDepositTerms } from './perpsDepositTerms';
import {
    PerpsDepositProviderFees,
    PerpsDepositQuote,
    PerpsDepositQuoteError,
    readPerpsDepositQuote
} from './perpsDepositQuote';
import {
    PerpsDepositQuoteInput,
    perpsDepositQuoteRequest,
    quotePerpsDeposit,
    requestPerpsDepositQuote
} from './perpsDepositQuoteService';
import {
    keyRegistrationCalldata,
    keyRegistrationRequest,
    PerpsKeyRegistration,
    PerpsKeyRegistrationPreview,
    readPerpsKeyRegistrationPreview,
    signedKeyRegistrationOperation
} from './perpsKeyRegistration';
import {
    PerpsDepositRegistrationError,
    recordDepositBeforeBroadcast,
    registerDeposit
} from './perpsDepositRegistrar';
import {
    journaledDepositMatchesQuote,
    perpsRequoteIsAcceptable,
    perpsSigningDeadlineMs
} from './perpsDepositRequote';
import { fundingDeclaredAmount, PERPS_USDC_DECIMALS } from './perpsFundingAmount';
import { sameFundingAddress } from './perpsFundingAssetId';
import {
    depositBlocksNewPayment,
    depositIsInFlight,
    depositMainPayloadId,
    PerpsDepositRegistration,
    PerpsFundingJournal,
    PerpsPendingDeposit
} from './perpsFundingJournal';
import {
    PerpsOperationError,
    perpsOperationFee,
    perpsOperationFeeUnits,
    PerpsOperationSource,
    PerpsSignedStep,
    sendPerpsOperation,
    signPerpsDocuments
} from './perpsOperationSender';

export type PerpsDepositServiceErrorKind =
    | 'paymentInProgress'
    | 'quoteExpired'
    /** The payment being finished is no longer the one the journal holds. */
    | 'resumedPaymentChanged'
    | 'registrationRejected'
    /** The quote signed for the key registration differs from the confirmed one: it is shown, and paid on a second confirm. */
    | 'requoted'
    /** A deposit in the journal carries this quote's id but not its payloads, amount, asset or network. */
    | 'journalMismatch'
    /** The node refused the payment: the coin the fee is paid in does not cover it. */
    | 'insufficientNetworkFee'
    /** The payment cannot go through the relayer: it is not a plain EVM payment, or it is not the quote's own. */
    | 'relayUnavailable'
    /** The service holds another Ethereum address for this wallet, or another wallet holds this one. */
    | 'bindingRefused';

/** A quote that replaced the confirmed one, with the network fee it carries. */
export interface PerpsDepositRequote {
    readonly quote: PerpsDepositQuote;
    readonly networkFeeUnits?: bigint;
    /** The payment after an approval cannot be priced yet, as in the review. */
    readonly feeUnknownUntilApproved: boolean;
}

export class PerpsDepositServiceError extends Error {
    constructor(
        readonly kind: PerpsDepositServiceErrorKind,
        detail?: string,
        readonly requote?: PerpsDepositRequote
    ) {
        super(`perps deposit: ${kind}${detail ? ` (${detail})` : ''}`);
        this.name = 'PerpsDepositServiceError';
    }
}

/** What the confirmation states, and what `pay` is then bound to. */
export interface PerpsDepositReview {
    /**
     * The payment, checked. When the deposit registers the key through a
     * preview, it is the payment alone, asked for to price the network fee;
     * the one that is sent is quoted once the preview is signed.
     */
    readonly quote: PerpsDepositQuote;
    readonly source: PerpsOperationSource;
    /** In the source chain's coin; unset when a payload cannot be priced before an earlier one is on chain. */
    readonly networkFeeUnits?: bigint;
    /**
     * The payment after an approval cannot be priced before the approval is
     * on chain, so the fee is unknown: paying needs the user's separate
     * acknowledgement of that.
     */
    readonly feeUnknownUntilApproved: boolean;
    /** USDC units credited to the perps account. */
    readonly creditedUnits: bigint;
    readonly expiresAtMs: number;
    readonly estimatedDurationSeconds?: number;
    readonly providerFees?: PerpsDepositProviderFees;
    /**
     * Where paying delegates the wallet's address to the Hermes delegate
     * (EIP-7702), which it keeps after the deposit: Ethereum for a key
     * registration, the source chain for a folded batch.
     */
    readonly delegatedNetworks: readonly ChainKitNetwork[];
    /** Lighter knows no account for the beneficiary: this deposit creates it. */
    readonly createsAccount: boolean;
    /** Registers the key on the account: paying signs the preview and asks for the quote it sends. */
    readonly registering?: PerpsKeyRegistrationPreview;
    readonly registration?: PerpsKeyRegistration;
    /** The sender's wallet of the jetton a TON deposit sends, as it was checked. */
    readonly tonJettonWallet?: string;
}

/**
 * Quotes, checks what it would sign, and prices it. Nothing is written and
 * nothing is unlocked. With a `registration` the quote names the trading key:
 * the backend decides whether it needs registering, and drops it on an
 * account that exists.
 */
export const reviewPerpsDeposit = async (
    api: PerpsApi,
    input: PerpsDepositQuoteInput & {
        source: PerpsOperationSource;
        registration?: PerpsKeyRegistration;
    },
    signal?: AbortSignal
): Promise<PerpsDepositReview> => {
    const { registration, source } = input;
    const request: DepositQuoteRequest = {
        ...perpsDepositQuoteRequest(input),
        changePubKey: registration && keyRegistrationRequest(registration)
    };
    const { quote: quoted, rawPayloads } = await requestPerpsDepositQuote(api, request, signal);
    await perpsServerClock.sync();
    const nowMs = perpsServerClock.signingNowMs();

    let quote: PerpsDepositQuote;
    let registering: PerpsKeyRegistrationPreview | undefined;
    const { security } = input;
    if (quoted.preview) {
        if (!registration) throw new PerpsDepositQuoteError('unexpectedPreview');
        if (!security)
            throw new PerpsDepositQuoteError('malformedKeyRegistration', 'perps_security');
        registering = readPerpsKeyRegistrationPreview({
            quote: quoted,
            rawPayloads,
            request,
            registration,
            security,
            nowMs
        });
        // A preview holds signatures only; the payment quote supplies the source fee.
        quote = await quotePerpsDeposit(api, input, signal);
    } else {
        const read = readPerpsDepositQuote({
            quote: quoted,
            rawPayloads,
            request,
            nowMs,
            registersKey: registration !== undefined,
            security
        });
        quote = {
            ...read,
            relayPaymentUnits: checkPerpsDepositTerms(read, {
                security,
                keyRegistrationCalldata: registration && keyRegistrationCalldata(registration),
                tonJettonWallet: input.tonJettonWallet
            })
        };
    }

    const { network } = quote.sourceAsset;
    // From Ethereum the registered payment carries a delegation the plain one
    // does not, so the plain one's own gas would misprice it.
    const fee =
        registering && network === 'eth'
            ? { units: quote.quotedNetworkFeeUnits, paymentUnpriced: false }
            : await perpsOperationFee({
                  operationId: quote.operationId,
                  payloadsJson: quote.payloadsJson,
                  source,
                  approvalFirst: quote.payloads[0]?.kind === 'approval'
              });
    const networkFeeUnits = fee.units;
    const delegated: ChainKitNetwork[] = quote.payloads.some(payload => payload.delegation)
        ? [network]
        : [];
    return {
        quote,
        source,
        networkFeeUnits,
        feeUnknownUntilApproved: networkFeeUnits === undefined && fee.paymentUnpriced,
        creditedUnits: registering?.depositAmountUnits ?? quote.depositAmountUnits,
        expiresAtMs: registering?.expiresAtMs ?? quote.expiresAtMs,
        estimatedDurationSeconds: registering
            ? registering.estimatedDurationSeconds
            : quote.estimatedDurationSeconds,
        providerFees: registering ? registering.providerFees : quote.providerFees,
        delegatedNetworks: registering
            ? ['eth', ...delegated.filter(delegatedNetwork => delegatedNetwork !== 'eth')]
            : delegated,
        // The first answer, not a preview's plain re-quote: only a quote
        // with a key to register waits for Lighter.
        createsAccount: quoted.accountUninitialized === true,
        registering,
        registration,
        tonJettonWallet: input.tonJettonWallet
    };
};

/**
 * Records which Ethereum address the wallet owns, unless the service holds it
 * already. A deposit is recorded only against a bound address.
 */
export const ensurePerpsAccountBound = async (
    api: PerpsApi,
    args: { walletId: string; walletAuthKey: string; mnemonic: string[]; beneficiary: string }
): Promise<void> => {
    let bound: string | undefined;
    try {
        bound = (await api.account.getAccount()).l1Address ?? undefined;
    } catch (e) {
        throw await toPerpsApiError(e);
    }
    if (bound) {
        if (!sameFundingAddress(bound, args.beneficiary)) {
            throw new PerpsDepositServiceError('bindingRefused', 'another address is bound');
        }
        return;
    }
    const binding = await signPerpsAccountBinding(args);
    if (!sameFundingAddress(binding.l1Address, args.beneficiary)) {
        throw new PerpsDepositServiceError('bindingRefused', 'seed derives another address');
    }
    const outcome = await bindPerpsAccount(api, binding);
    if (outcome.kind !== 'bound') {
        throw new PerpsDepositServiceError('bindingRefused', outcome.kind);
    }
};

export type PerpsDepositOutcome =
    /** Sent, and the backend follows it or will on the next retry. */
    | { kind: 'registered'; operationId: string }
    /** Sent, with no record the backend could be given yet. */
    | { kind: 'authorizationRequired'; operationId: string };

export interface PerpsDepositRecording {
    api: PerpsApi;
    journal: PerpsFundingJournal;
}

export interface PerpsDepositRelay {
    /**
     * Answers the hash of the transaction that went out, when it names one.
     * Throws {@link PerpsBatteryRelayError} on the Battery path.
     */
    send: (route: PerpsDepositRelayRoute) => Promise<{ hash?: string }>;
}

export interface PerpsDepositPayment extends PerpsDepositRecording {
    walletId: string;
    mnemonic: string[];
    /** Runs once the payment is certain to be attempted, before anything is written. */
    ensureBinding: () => Promise<void>;
    review: PerpsDepositReview;
    /**
     * Refuses a fee the coin balance does not cover. A key registration paid
     * from Ethereum knows its fee only once the preview is signed.
     */
    validateNetworkFee?: (feeUnits: bigint) => Promise<void> | void;
    /** The user accepted a fee that is unknown until the approval is on chain. */
    acceptUnknownFee?: boolean;
    /** Sends the review's calls through the relayer, which pays the network fee. Unset: the wallet pays. */
    relayed?: PerpsDepositRelay;
    /** The quote that replaced the reviewed one and is on screen now, if any. */
    shownRequote?: PerpsDepositQuote;
    sourceSymbol: string;
    sourceDecimals: number;
}

/**
 * The quote a key registration was signed for, by what the preview states:
 * confirming the preview again pays that quote rather than a new one. The
 * backend's quote id is no key: another quote may carry it.
 */
const registeredQuotes = new Map<string, PerpsDepositQuote>();

/**
 * Quotes that replaced the confirmed one and were shown: the next confirm of
 * the same preview accepts one only while the screen still shows it.
 */
const shownRequotes = new Map<string, PerpsDepositQuote>();

const sameQuote = (a: PerpsDepositQuote, b: PerpsDepositQuote | undefined): boolean =>
    b !== undefined && a.operationId === b.operationId && a.payloadsJson === b.payloadsJson;

const previewKey = (preview: PerpsKeyRegistrationPreview): string =>
    JSON.stringify([
        preview.payloadsJson,
        preview.sourceAmountUnits.toString(),
        preview.sourceAsset.raw.toLowerCase(),
        preview.sourceAsset.network,
        preview.sender.toLowerCase(),
        preview.beneficiary.toLowerCase()
    ]);

const freshQuote = (quote: PerpsDepositQuote | undefined): PerpsDepositQuote | undefined =>
    quote && quote.expiresAtMs > perpsServerClock.signingNowMs() ? quote : undefined;

/**
 * Signs what the preview asks for and asks again with the signatures: that
 * answer is the quote to send, priced anew, since the aggregator's quote is
 * bound to the signed calls. It is signed without being shown only when it
 * has the amount and route that were confirmed, credits at most 1% less and
 * costs no more; otherwise it is shown first and paid on the next confirm.
 */
const registeredQuote = async (
    payment: PerpsDepositPayment,
    preview: PerpsKeyRegistrationPreview
): Promise<PerpsDepositQuote> => {
    const key = previewKey(preview);
    const known = freshQuote(registeredQuotes.get(key));
    if (known) return known;
    const shown = freshQuote(shownRequotes.get(key));
    shownRequotes.delete(key);
    if (shown && sameQuote(shown, payment.shownRequote)) {
        registeredQuotes.set(key, shown);
        return shown;
    }
    const signed = await signPerpsDocuments({
        operationId: preview.operationId,
        payloadsJson: preview.payloadsJson,
        owner: preview.beneficiary,
        mnemonic: payment.mnemonic
    });
    const request: DepositQuoteRequest = {
        sourceAsset: preview.sourceAsset.raw,
        sourceAmount: preview.sourceAmountUnits.toString(),
        senderAddress: preview.sender,
        destinationAddress: preview.beneficiary,
        changePubKey: keyRegistrationRequest(preview.registration),
        operation: signedKeyRegistrationOperation(preview, signed)
    };
    const { quote: quoted, rawPayloads } = await requestPerpsDepositQuote(payment.api, request);
    await perpsServerClock.sync();
    const read = readPerpsDepositQuote({
        quote: quoted,
        rawPayloads,
        request,
        nowMs: perpsServerClock.signingNowMs(),
        registersKey: true,
        security: preview.security
    });
    const quote: PerpsDepositQuote = {
        ...read,
        relayPaymentUnits: checkPerpsDepositTerms(read, {
            security: preview.security,
            keyRegistrationCalldata: keyRegistrationCalldata(preview.registration),
            tonJettonWallet: payment.review.tonJettonWallet
        })
    };
    const { review } = payment;
    const fee =
        preview.sourceAsset.network === 'eth'
            ? { units: quote.quotedNetworkFeeUnits, paymentUnpriced: false }
            : await perpsOperationFee({
                  operationId: quote.operationId,
                  payloadsJson: quote.payloadsJson,
                  source: review.source,
                  approvalFirst: quote.payloads[0]?.kind === 'approval'
              });
    const networkFeeUnits = fee.units;
    const feeUnknownUntilApproved = networkFeeUnits === undefined && fee.paymentUnpriced;
    const acceptable = perpsRequoteIsAcceptable(
        {
            route: review.quote.route,
            provider: review.quote.provider,
            sourceAssetId: review.quote.sourceAsset.raw,
            sourceAmountUnits: review.quote.sourceAmountUnits,
            creditedUnits: review.creditedUnits,
            networkFeeUnits: review.networkFeeUnits
        },
        {
            route: quote.route,
            provider: quote.provider,
            sourceAssetId: quote.sourceAsset.raw,
            sourceAmountUnits: quote.sourceAmountUnits,
            creditedUnits: quote.depositAmountUnits,
            networkFeeUnits
        },
        review.feeUnknownUntilApproved &&
            feeUnknownUntilApproved &&
            payment.acceptUnknownFee === true
    );
    if (!acceptable) {
        shownRequotes.set(key, quote);
        throw new PerpsDepositServiceError('requoted', undefined, {
            quote,
            networkFeeUnits,
            feeUnknownUntilApproved
        });
    }
    registeredQuotes.set(key, quote);
    return quote;
};

/** One payment at a time per wallet: a second confirm must not send the same quote twice. */
const paying = new Set<string>();

/** Whether a payment of this wallet is being sent right now; its deposit is not for anyone else to drive. */
export const isPerpsDepositPaying = (walletId: string): boolean => paying.has(walletId);

const makeRegistration = (deposit: PerpsPendingDeposit): PerpsDepositRegistration => {
    const mainId = depositMainPayloadId(deposit);
    const mainHash = deposit.transmission.steps.find(step => step.payloadId === mainId)?.hash;
    if (deposit.route === 'directGateway' && !mainHash) {
        throw new PerpsDepositRegistrationError('missingRegistration', deposit.operationId);
    }
    return {
        operationId: deposit.operationId,
        assetId: deposit.sourceAssetId,
        // Declared in USDC, as the backend records it: Lighter keeps only
        // what arrives, so this stays the only copy of what was meant.
        amount: fundingDeclaredAmount(BigInt(deposit.depositAmountUnits), PERPS_USDC_DECIMALS),
        l1TxHash: deposit.route === 'directGateway' ? mainHash?.toLowerCase() : undefined,
        executionId: deposit.executionId
    };
};

/**
 * The payload the deposit is recorded ahead of. One paid from another chain
 * is named by its execution, so it is recorded before anything goes out; a
 * direct one by the hash of its gateway call, so before that call.
 */
const recordedBeforePayloadId = (deposit: PerpsPendingDeposit): string | undefined => {
    if (deposit.route === 'directGateway') return depositMainPayloadId(deposit);
    const payloads: unknown = JSON.parse(deposit.transmission.payloadsJson);
    const first: unknown = Array.isArray(payloads) ? payloads[0] : undefined;
    const id = (first as { id?: unknown } | undefined)?.id;
    return typeof id === 'string' ? id : undefined;
};

/** Posted right away; a failure leaves the stage for a later retry to find. */
const register = async (
    { api, journal }: PerpsDepositRecording,
    deposit: PerpsPendingDeposit
): Promise<PerpsDepositOutcome> => {
    let current = deposit;
    if (deposit.stage === 'registrationPending') {
        try {
            current = await registerDeposit(api, journal, deposit);
        } catch {
            return { kind: 'registered', operationId: deposit.operationId };
        }
    }
    if (current.stage === 'failed' || current.stage === 'refunded') {
        throw new PerpsDepositServiceError('registrationRejected', current.operationId);
    }
    return { kind: 'registered', operationId: current.operationId };
};

/**
 * Gives the backend its record of a deposit whose payment is out, building
 * the record first when none was made. It needs no keys.
 */
export const finishDepositRegistration = async (
    payment: PerpsDepositRecording,
    deposit: PerpsPendingDeposit
): Promise<PerpsDepositOutcome> => {
    const registration = deposit.registration ?? makeRegistration(deposit);
    const current = await payment.journal.update(deposit.operationId, stored => ({
        ...stored,
        registration: stored.registration ?? registration,
        stage: stored.depositId ? 'registeredPending' : 'registrationPending'
    }));
    return register(payment, current);
};

/** Sent, but the record could not be made: kept apart so that a retry only records it. */
const awaitingRecord = async (
    payment: PerpsDepositRecording,
    operationId: string
): Promise<PerpsDepositOutcome> => {
    await payment.journal
        .update(operationId, stored =>
            stored.stage === 'sourcePending' ? { ...stored, stage: 'needsAuthorization' } : stored
        )
        .catch(() => undefined);
    return { kind: 'authorizationRequired', operationId };
};

const persistStep = async (
    { api, journal }: PerpsDepositPayment,
    operationId: string,
    step: PerpsSignedStep
): Promise<void> => {
    const current = await journal.persistStep(operationId, step);
    if (
        current.registration ||
        step.broadcastAttempted ||
        step.acknowledged ||
        step.payloadId !== recordedBeforePayloadId(current)
    ) {
        return;
    }
    let registration: PerpsDepositRegistration;
    try {
        registration = makeRegistration(current);
    } catch {
        return;
    }
    const proved = await journal.update(operationId, stored => ({ ...stored, registration }));
    await recordDepositBeforeBroadcast(api, journal, proved);
};

const payloadIdsOf = (payloadsJson: string): string[] => {
    const payloads: unknown = JSON.parse(payloadsJson);
    return (Array.isArray(payloads) ? payloads : []).flatMap((payload: { id?: unknown }) =>
        typeof payload?.id === 'string' ? [payload.id] : []
    );
};

/**
 * Hands the deposit's calls to the relayer in one operation. Each payload gets
 * a step with no signed bytes, so the deposit is recorded with the backend
 * before anything goes out and a reload finds it. A refusal before the relayer
 * broadcast drops the steps again; any other answer leaves them acknowledged,
 * since the operation may be on chain and is not sent twice.
 */
export const sendRelayed = async (
    payment: PerpsDepositPayment,
    relayed: PerpsDepositRelay,
    deposit: PerpsPendingDeposit,
    registered?: PerpsDepositQuote
): Promise<void> => {
    const { review } = payment;
    // A deposit that registers the key is paid with the quote signed for it.
    const quote = review.registering ? registered : review.quote;
    const calls = quote && perpsDepositRelayCalls(quote);
    const route: PerpsDepositRelayRoute | undefined =
        quote && (calls ? { kind: 'evm', calls } : perpsDepositBatteryRoute(quote));
    if (!quote || !route || !journaledDepositMatchesQuote(deposit, quote)) {
        throw new PerpsDepositServiceError('relayUnavailable', deposit.operationId);
    }
    const ids = payloadIdsOf(deposit.transmission.payloadsJson);
    const mainId = ids[ids.length - 1];
    const saved = deposit.transmission.steps;
    if (ids.every(id => saved.find(step => step.payloadId === id)?.acknowledged)) return;
    if (saved.some(step => step.broadcastAttempted)) {
        throw new PerpsOperationError('broadcastFailed', 'relayed payment may be out');
    }
    const stepOf = (id: string, state: Partial<PerpsSignedStep>): PerpsSignedStep => ({
        payloadId: id,
        nonce: '0',
        data: '0x',
        acknowledged: false,
        broadcastAttempted: false,
        relayed: true,
        ...state
    });
    for (const id of ids) await persistStep(payment, deposit.operationId, stepOf(id, {}));
    for (const id of ids) {
        await persistStep(payment, deposit.operationId, stepOf(id, { broadcastAttempted: true }));
    }
    let hash: string | undefined;
    try {
        ({ hash } = await relayed.send(route));
    } catch (thrown) {
        const e = thrown instanceof PerpsBatteryRelayError ? thrown.failure : thrown;
        const mayHaveSent =
            thrown instanceof PerpsBatteryRelayError
                ? thrown.mayHaveBroadcast
                : e instanceof EvmGaslessError && e.mayHaveBroadcast;
        if (mayHaveSent) {
            for (const id of ids) {
                await persistStep(
                    payment,
                    deposit.operationId,
                    stepOf(id, { broadcastAttempted: true, acknowledged: true })
                );
            }
        } else {
            await payment.journal.update(deposit.operationId, stored => ({
                ...stored,
                transmission: { ...stored.transmission, steps: [] }
            }));
        }
        if (e instanceof EvmGaslessError && e.code === 'insufficient_funds') {
            throw new PerpsOperationError('insufficientFunds', mainId, e);
        }
        throw e;
    }
    for (const id of ids) {
        await persistStep(
            payment,
            deposit.operationId,
            stepOf(id, {
                broadcastAttempted: true,
                acknowledged: true,
                hash: id === mainId ? hash : undefined
            })
        );
    }
};

const send = async (
    payment: PerpsDepositPayment,
    deposit: PerpsPendingDeposit,
    registered?: PerpsDepositQuote
): Promise<PerpsDepositOutcome> => {
    const { api, journal } = payment;
    const { operationId, transmission } = deposit;
    // A resumed payment whose registration was built but never posted.
    await recordDepositBeforeBroadcast(api, journal, deposit);
    try {
        await perpsServerClock.sync();
        if (payment.relayed) {
            await sendRelayed(payment, payment.relayed, deposit, registered);
        } else
            await sendPerpsOperation({
                operationId: transmission.operationId,
                payloadsJson: transmission.payloadsJson,
                source: transmission.source,
                mnemonic: payment.mnemonic,
                intent: {
                    assetId: deposit.sourceAssetId,
                    symbol: deposit.sourceSymbol,
                    decimals: deposit.sourceDecimals,
                    amountUnits: BigInt(deposit.sourceAmountUnits)
                },
                expiresAtMs: transmission.expiresAtMs,
                saved: transmission.steps,
                persist: step => persistStep(payment, operationId, step),
                now: () => perpsServerClock.signingNowMs()
            });
    } catch (e) {
        const current = await journal.deposit(operationId);
        if (!current) throw e;
        const { steps } = current.transmission;
        if (steps.length === 0) {
            await journal.remove(operationId);
        } else {
            const mainId = depositMainPayloadId(current);
            const main = steps.find(step => step.payloadId === mainId);
            // The main payload may be out: the deposit is followed, not failed.
            if (main?.broadcastAttempted && (current.route === 'crosschainSwap' || main.hash)) {
                try {
                    return await finishDepositRegistration(payment, current);
                } catch {
                    return awaitingRecord(payment, operationId);
                }
            }
            if (e instanceof PerpsOperationError && e.kind === 'quoteExpired') {
                await journal.update(operationId, stored => ({ ...stored, stage: 'failed' }));
            }
        }
        if (e instanceof PerpsOperationError && e.kind === 'insufficientFunds') {
            throw new PerpsDepositServiceError(
                'insufficientNetworkFee',
                transmission.source.network
            );
        }
        throw e;
    }
    const current = await journal.deposit(operationId);
    if (!current) throw new PerpsDepositServiceError('resumedPaymentChanged', operationId);
    try {
        return await finishDepositRegistration(payment, current);
    } catch (e) {
        if (e instanceof PerpsDepositServiceError && e.kind === 'registrationRejected') throw e;
        return awaitingRecord(payment, operationId);
    }
};

const continuePrior = async (
    payment: PerpsDepositPayment,
    prior: PerpsPendingDeposit,
    registered?: PerpsDepositQuote
): Promise<PerpsDepositOutcome> => {
    switch (prior.stage) {
        case 'registrationPending':
        case 'registeredPending':
        case 'credited':
        case 'unconfirmed':
            return register(payment, prior);
        case 'needsAuthorization':
            return finishDepositRegistration(payment, prior).catch(() =>
                awaitingRecord(payment, prior.operationId)
            );
        case 'failed':
        case 'refunded':
            throw new PerpsDepositServiceError('registrationRejected', prior.operationId);
        default:
            // Confirmed again after a failure that kept it, such as a fee the balance did not cover.
            return send(payment, prior, registered);
    }
};

/**
 * Sends the reviewed deposit in one unlock. The deposit is written to the
 * journal before its first signature, every signature before its broadcast,
 * and the deposit is recorded with the backend before the payment goes out.
 * What happens after the broadcast is the backend's to report.
 */
export const payPerpsDeposit = async (
    payment: PerpsDepositPayment
): Promise<PerpsDepositOutcome> => {
    const { journal, walletId, review } = payment;
    const { registering } = review;
    const now = () => perpsServerClock.signingNowMs();
    await perpsServerClock.sync();
    if (paying.has(walletId)) throw new PerpsDepositServiceError('paymentInProgress');
    paying.add(walletId);
    try {
        if (review.expiresAtMs <= now()) throw new PerpsDepositServiceError('quoteExpired');
        await payment.ensureBinding();
        // The unlock and the binding may have outlived the quote.
        if (review.expiresAtMs <= now()) throw new PerpsDepositServiceError('quoteExpired');

        if (review.networkFeeUnits === undefined && !payment.relayed) {
            // Paid in the chain's coin, a fee nobody priced is a fee nobody agreed to.
            if (!(review.feeUnknownUntilApproved && payment.acceptUnknownFee)) {
                throw new PerpsOperationError('feeUnavailable', 'network fee unknown');
            }
        }

        let { quote } = review;
        if (registering) {
            quote = await registeredQuote(payment, registering);
            if (registering.sourceAsset.network === 'eth') {
                const feeUnits = await perpsOperationFeeUnits({
                    operationId: quote.operationId,
                    payloadsJson: quote.payloadsJson,
                    source: review.source
                });
                if (feeUnits === undefined) {
                    throw new PerpsOperationError('feeUnavailable', 'key registration payment');
                }
                await payment.validateNetworkFee?.(feeUnits);
            }
            if (quote.expiresAtMs <= now()) throw new PerpsDepositServiceError('quoteExpired');
        }

        const own = (await journal.all()).filter(deposit => deposit.walletId === walletId);
        const prior = own.find(deposit => journaledDepositMatchesQuote(deposit, quote));
        if (prior) {
            const renewed =
                prior.stage === 'sourcePending'
                    ? await journal.update(prior.operationId, stored => ({
                          ...stored,
                          transmission: {
                              ...stored.transmission,
                              expiresAtMs: perpsSigningDeadlineMs(quote.expiresAtMs, now())
                          }
                      }))
                    : prior;
            return await continuePrior(payment, renewed, quote);
        }
        // The backend's quote id is no proof of what a stored deposit signs: a quote that
        // reuses one for other terms neither resumes nor reports it paid.
        if (own.some(deposit => deposit.quoteId === quote.quoteId && depositIsInFlight(deposit))) {
            throw new PerpsDepositServiceError('journalMismatch', quote.quoteId);
        }

        for (const deposit of own.filter(depositBlocksNewPayment)) {
            // A payment that signed nothing it could have sent, past its quote, left nothing behind.
            const sentNothing = !deposit.transmission.steps.some(step => step.broadcastAttempted);
            if (!sentNothing || deposit.transmission.expiresAtMs > now()) {
                throw new PerpsDepositServiceError('paymentInProgress');
            }
            await journal.remove(deposit.operationId);
        }

        const saved = await journal.saveIfAbsent({
            operationId: uuidv4(),
            walletId,
            createdAtMillis: Date.now(),
            stage: 'sourcePending',
            route: quote.route,
            beneficiary: quote.beneficiary,
            sourceAssetId: quote.sourceAsset.raw,
            sourceSymbol: payment.sourceSymbol,
            sourceDecimals: payment.sourceDecimals,
            sourceAmountUnits: quote.sourceAmountUnits.toString(),
            depositAmountUnits: quote.depositAmountUnits.toString(),
            quoteId: quote.quoteId,
            executionId: quote.executionId,
            estimatedDurationSeconds: review.estimatedDurationSeconds,
            transmission: {
                operationId: quote.operationId,
                payloadsJson: quote.payloadsJson,
                source: review.source,
                expiresAtMs: perpsSigningDeadlineMs(quote.expiresAtMs, now()),
                steps: []
            }
        });
        if (!saved.inserted) throw new PerpsDepositServiceError('paymentInProgress');
        return await send(payment, saved.deposit, quote);
    } finally {
        paying.delete(walletId);
    }
};
