import type {
    Account,
    ChainMediator,
    CryptoWallet,
    Fee,
    Operation,
    OpPayload
} from '@tonkeeper/chainkit';
import { keccak256 } from 'ethers';

import { chainkit, loadChainkit } from '../../../chains/chainkitLoader';
import { delay } from '../../../utils/common';
import {
    ChainKitAddressType,
    chainKitAddressTypeOf,
    chainKitChainOf,
    ChainKitNetwork,
    getChainKitMediator
} from '../../chainkit/chainKitClient';
import { isChainKitInsufficientFunds } from '../../chainkit/chainKitErrors';
import { buildChainKitAsset, parseTransferAsset } from '../../chainkit/multichainTransferService';
import { isEvmFundingNetwork, sameFundingAddress } from './perpsFundingAssetId';

export type PerpsOperationErrorKind =
    | 'quoteExpired'
    | 'malformed'
    /** The unlocked keys are not the ones the operation was quoted for. */
    | 'keyMismatch'
    | 'feeUnavailable'
    /** The node refused the payload for want of funds, so it never went out. */
    | 'insufficientFunds'
    | 'nonceUnavailable'
    /** The delegation a payment carries was quoted for another nonce than the one it is sent with. */
    | 'staleAuthorization'
    /** The chain library refused the operation against what the user entered: a foreign delegate or chain, or wrong decimals. */
    | 'validationRefused'
    | 'signingFailed'
    /** The node's answer is ambiguous; the signed bytes are kept for a retry that cannot pay twice. */
    | 'broadcastFailed';

export class PerpsOperationError extends Error {
    constructor(readonly kind: PerpsOperationErrorKind, detail?: string, cause?: unknown) {
        super(`perps operation: ${kind}${detail ? ` (${detail})` : ''}`);
        this.name = 'PerpsOperationError';
        this.cause = cause;
    }
}

/** One payload's signed bytes, as the journal keeps them from before the broadcast. */
export interface PerpsSignedStep {
    readonly payloadId: string;
    readonly nonce: string;
    /** A base64 BOC on TON, `0x` hex on EVM, hex on Tron and Bitcoin. */
    readonly data: string;
    /** Known before the broadcast on EVM only. */
    readonly hash?: string;
    readonly acknowledged: boolean;
    readonly broadcastAttempted: boolean;
    /** Sent by the relayer, which signs and broadcasts itself: there are no bytes to send again. */
    readonly relayed?: boolean;
}

/** The address an operation was quoted for, on the chain it is sent on. */
export interface PerpsOperationSource {
    readonly network: ChainKitNetwork;
    readonly address: string;
    readonly addressType: ChainKitAddressType;
}

/** What the user entered to send, which the chain library checks the operation against before anything is signed. */
export interface PerpsSpendIntent {
    readonly assetId: string;
    readonly symbol: string;
    readonly decimals: number;
    readonly amountUnits: bigint;
}

/** How long a payload the chain cannot price before the previous one lands waits for it. */
const CONFIRMATION_TIMEOUT_MS = 120_000;
const CONFIRMATION_POLL_MS = 3_000;
/** How long a broadcast the node did not acknowledge is looked for on chain. */
const RECONCILE_TIMEOUT_MS = 15_000;
const RECONCILE_POLL_MS = 1_000;

const parse = (operationId: string, payloadsJson: string): Operation => {
    try {
        return chainkit().Operation.Companion.parseWith(operationId, payloadsJson);
    } catch (e) {
        throw new PerpsOperationError('malformed', operationId, e);
    }
};

/** The sender with the chain's own coin, which its fees are paid in. */
const accountOf = (source: PerpsOperationSource, wallet?: CryptoWallet): Account => {
    const kit = chainkit();
    const chain = chainKitChainOf(source.network);
    const address = kit.Address.Companion.force(
        source.address,
        chain,
        chainKitAddressTypeOf(source.addressType)
    );
    const coin = kit.Asset.Coin.Companion.of(chain);
    return wallet
        ? kit.Account.Companion.owned(
              address,
              coin,
              wallet.getPublicKeyHex(chain),
              wallet.getPublicKeySegWit(chain)
          )
        : kit.Account.Companion.watch(address, coin);
};

const feeOf = async (
    mediator: ChainMediator,
    payload: OpPayload,
    account: Account
): Promise<Fee> => {
    let error: unknown;
    try {
        const result = await mediator.operation.calculateFee(payload, account, null);
        if (result.isOk && result.value) return result.value;
        error = result.error;
    } catch (e) {
        error = e;
    }
    throw new PerpsOperationError(
        isChainKitInsufficientFunds(error) ? 'insufficientFunds' : 'feeUnavailable',
        payload.id,
        error
    );
};

/**
 * What the operation costs on its chain, in that chain's own coin. `units` is
 * unset when a payload cannot be priced before an earlier one is on chain.
 * `paymentUnpriced` is set when that earlier one is an approval: only the
 * payment after it cannot be priced yet. No keys: the review asks before the
 * user has agreed to anything.
 */
export const perpsOperationFee = async (args: {
    operationId: string;
    payloadsJson: string;
    source: PerpsOperationSource;
    /** The first payload is an approval the payment waits for. */
    approvalFirst?: boolean;
}): Promise<{ units?: bigint; paymentUnpriced: boolean }> => {
    try {
        await loadChainkit();
        const mediator = await getChainKitMediator(args.source.network);
        const account = accountOf(args.source);
        let total = 0n;
        const { payloads } = parse(args.operationId, args.payloadsJson);
        for (let index = 0; index < payloads.length; index++) {
            try {
                total += (await feeOf(mediator, payloads[index], account)).amount;
            } catch {
                const afterApproval = args.approvalFirst === true && index === 1;
                return { paymentUnpriced: afterApproval && payloads.length === 2 };
            }
        }
        return { units: total, paymentUnpriced: false };
    } catch {
        return { paymentUnpriced: false };
    }
};

export const perpsOperationFeeUnits = async (args: {
    operationId: string;
    payloadsJson: string;
    source: PerpsOperationSource;
}): Promise<bigint | undefined> => (await perpsOperationFee(args)).units;

type TransactionState = 'confirmed' | 'pending' | 'failed' | undefined;

const transactionState = async (
    mediator: ChainMediator,
    account: Account,
    hash: string
): Promise<TransactionState> => {
    try {
        const found = await mediator.transaction.findTransaction(account, hash, 0n);
        const status: unknown = found.isOk ? found.value?.status : undefined;
        if (status === undefined) return undefined;
        const { TransactionStatus } = chainkit();
        if (status instanceof TransactionStatus.Failed) return 'failed';
        return status === (TransactionStatus.Confirmed as unknown) ? 'confirmed' : 'pending';
    } catch {
        return undefined;
    }
};

/**
 * A payment that delegates its own sender carries an authorization for the
 * nonce after the transaction's: the chain checks it once the transaction's
 * own nonce is spent.
 */
const checkAuthorization = (payloadsJson: string, payloadId: string, nonce: bigint): void => {
    const payloads: unknown = JSON.parse(payloadsJson);
    const payload = (Array.isArray(payloads) ? payloads : []).find(
        (item: { id?: unknown }) => item?.id === payloadId
    ) as { meta?: { authorization?: { nonce?: unknown } } } | undefined;
    const authorization = payload?.meta?.authorization;
    if (authorization == null) return;
    if (typeof authorization.nonce !== 'number' || BigInt(authorization.nonce) !== nonce + 1n) {
        throw new PerpsOperationError('staleAuthorization', payloadId);
    }
};

/**
 * An EIP-7702 authorization signed ahead of its transaction has no expiry,
 * so it is signed only for the owner's current nonce: one for a later nonce
 * would stay usable after the delegation is revoked.
 */
export const checkDocumentAuthorizations = async (
    mediator: ChainMediator,
    account: Account,
    payloadsJson: string
): Promise<void> => {
    const payloads: unknown = JSON.parse(payloadsJson);
    const authorizations = (Array.isArray(payloads) ? payloads : []).filter(
        (item: { type?: unknown }) => item?.type === 'eip7702/authorization'
    ) as { id?: string; meta?: { nonce?: unknown } }[];
    if (authorizations.length === 0) return;
    let current: bigint;
    try {
        const result = await mediator.account.estimateNonce(account);
        if (!result.isOk || result.value === null || result.value === undefined) {
            throw result.error;
        }
        current = result.value;
    } catch (e) {
        throw new PerpsOperationError('nonceUnavailable', 'eth', e);
    }
    for (const authorization of authorizations) {
        const nonce = authorization.meta?.nonce;
        if (
            typeof nonce !== 'number' ||
            !Number.isSafeInteger(nonce) ||
            BigInt(nonce) !== current
        ) {
            throw new PerpsOperationError('staleAuthorization', authorization.id);
        }
    }
};

/**
 * Signs an operation of documents only (an EIP-7702 authorization, an EIP-712
 * `Execute`) with the Ethereum key of `owner`, so nothing is broadcast and no
 * nonce of the owner's is spent. Answers the signer's output by payload id.
 */
export const signPerpsDocuments = async (args: {
    operationId: string;
    payloadsJson: string;
    owner: string;
    mnemonic: string[];
}): Promise<Record<string, string>> => {
    await loadChainkit();
    const kit = chainkit();
    const mediator = await getChainKitMediator('eth');
    const wallet = kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '));
    const chain = chainKitChainOf('eth');
    if (!sameFundingAddress(wallet.getAddress(chain).display, args.owner)) {
        throw new PerpsOperationError('keyMismatch', 'eth');
    }
    const account = accountOf(
        { network: 'eth', address: args.owner, addressType: 'default' },
        wallet
    );
    // A document is never broadcast: nothing to price, and no nonce of the owner's is spent.
    const fee = new kit.Fee.None(account.asset);
    await checkDocumentAuthorizations(mediator, account, args.payloadsJson);
    const signed: Record<string, string> = {};
    for (const payload of parse(args.operationId, args.payloadsJson).payloads) {
        let error: unknown;
        try {
            const result = await mediator.operation.sign(payload, account, fee, 0n, wallet);
            if (result.isOk && result.value) {
                signed[payload.id] = result.value;
                continue;
            }
            error = result.error;
        } catch (e) {
            error = e;
        }
        throw new PerpsOperationError('signingFailed', payload.id, error);
    }
    return signed;
};

/** The node's id for the signed bytes, where it can be told before they go out. */
const hashOf = (network: ChainKitNetwork, data: string): string | undefined =>
    isEvmFundingNetwork(network) ? keccak256(data).toLowerCase() : undefined;

/** The signed bytes in the encoding the chain's node takes. */
const rawTransaction = (network: ChainKitNetwork, data: string): string =>
    network === 'ton' ? Buffer.from(data, 'base64').toString('hex') : data;

/** Answers the node's hash for the step's signed bytes. */
const broadcastStep = async (args: {
    mediator: ChainMediator;
    account: Account;
    network: ChainKitNetwork;
    step: PerpsSignedStep;
    now: () => number;
}): Promise<string> => {
    const { mediator, account, step, now } = args;
    let error: unknown;
    try {
        const result = await mediator.transaction.sendRawTransaction(
            account,
            rawTransaction(args.network, step.data)
        );
        if (result.isOk && result.value) return result.value;
        error = result.error;
    } catch (e) {
        error = e;
    }
    if (isChainKitInsufficientFunds(error)) {
        throw new PerpsOperationError('insufficientFunds', step.payloadId, error);
    }
    // A node that failed to answer may still have taken the transaction.
    if (step.hash) {
        const deadline = now() + RECONCILE_TIMEOUT_MS;
        while (now() < deadline) {
            const state = await transactionState(mediator, account, step.hash);
            if (state === 'confirmed' || state === 'pending') return step.hash;
            await delay(RECONCILE_POLL_MS);
        }
    }
    throw new PerpsOperationError('broadcastFailed', step.payloadId, error);
};

/**
 * Sends `step` once more, or finds it out already. Marks it attempted before
 * the broadcast; a node that refuses it for want of funds unmarks it, since
 * nothing went out. Answers the step as the node acknowledged it.
 */
const deliverStep = async (args: {
    mediator: ChainMediator;
    account: Account;
    network: ChainKitNetwork;
    step: PerpsSignedStep;
    checkDeadline: () => void;
    persist: (step: PerpsSignedStep) => Promise<void>;
    now: () => number;
}): Promise<PerpsSignedStep> => {
    const { persist, checkDeadline } = args;
    let { step } = args;
    checkDeadline();
    if (!step.broadcastAttempted) {
        step = { ...step, broadcastAttempted: true };
        await persist(step);
    }
    let hash: string;
    try {
        hash = await broadcastStep({ ...args, step });
    } catch (e) {
        // Refused outright, it is no payment that may have been sent; the same bytes go out on a retry.
        if (e instanceof PerpsOperationError && e.kind === 'insufficientFunds') {
            await persist({ ...step, broadcastAttempted: false });
        }
        throw e;
    }
    step = { ...step, hash, acknowledged: true };
    await persist(step);
    return step;
};

/**
 * Signs and broadcasts every payload in order from the address the operation
 * was quoted for, and answers the hashes in the same order. Every signature
 * is handed to `persist` before its broadcast, and again once the node has
 * answered, so a reload finds what was sent and resumes with the same bytes.
 * `saved` are the steps of an earlier attempt. The nonce is read once and
 * handed out one per payload, so no payload waits for the one before it to
 * be mined, unless the chain cannot price it until then.
 */
export const sendPerpsOperation = async (args: {
    operationId: string;
    payloadsJson: string;
    source: PerpsOperationSource;
    mnemonic: string[];
    intent: PerpsSpendIntent;
    expiresAtMs: number;
    saved: readonly PerpsSignedStep[];
    persist: (step: PerpsSignedStep) => Promise<void>;
    now?: () => number;
}): Promise<string[]> => {
    const { source, persist } = args;
    const now = args.now ?? Date.now;
    const checkDeadline = () => {
        if (args.expiresAtMs <= now()) throw new PerpsOperationError('quoteExpired');
    };

    await loadChainkit();
    const kit = chainkit();
    const mediator = await getChainKitMediator(source.network);
    const chain = chainKitChainOf(source.network);
    const wallet = kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '));
    const unlocked = wallet.getAddress(chain, chainKitAddressTypeOf(source.addressType)).display;
    if (!sameFundingAddress(unlocked, source.address)) {
        throw new PerpsOperationError('keyMismatch', source.network);
    }
    const account = accountOf(source, wallet);
    const operation = parse(args.operationId, args.payloadsJson);

    const validate = async (): Promise<void> => {
        const { intent } = args;
        let finding: Awaited<ReturnType<ChainMediator['operation']['validate']>>;
        try {
            const asset = parseTransferAsset(intent.assetId, {
                symbol: intent.symbol,
                name: intent.symbol,
                decimals: intent.decimals
            });
            if (!asset) throw new Error(intent.assetId);
            const spent = buildChainKitAsset(asset, chain);
            // chain-kit checks the decimals of a token only; a coin's come from the listing and scale the signed amount.
            if (asset.isNative && spent.decimals !== intent.decimals) {
                throw new PerpsOperationError('validationRefused', 'WrongDecimals');
            }
            finding = await mediator.operation.validate(
                operation,
                account,
                new kit.Intent(
                    [new kit.Intent.Spend(spent, intent.amountUnits)],
                    null,
                    kit.Intent.Source.Wallet
                )
            );
        } catch (e) {
            if (e instanceof PerpsOperationError) throw e;
            throw new PerpsOperationError('validationRefused', 'validation failed', e);
        }
        if (finding?.refused) {
            throw new PerpsOperationError('validationRefused', finding.type);
        }
    };

    const readNonce = async (): Promise<bigint> => {
        try {
            const result = await mediator.account.estimateNonce(account);
            if (result.isOk && result.value !== null && result.value !== undefined) {
                return result.value;
            }
            throw result.error;
        } catch (e) {
            throw new PerpsOperationError('nonceUnavailable', source.network, e);
        }
    };

    const waitForConfirmation = async (hash: string): Promise<void> => {
        const deadline = Math.min(args.expiresAtMs, now() + CONFIRMATION_TIMEOUT_MS);
        while (now() < deadline) {
            const state = await transactionState(mediator, account, hash);
            if (state === 'confirmed') return;
            if (state === 'failed') {
                throw new PerpsOperationError('signingFailed', 'previous transaction failed');
            }
            await delay(CONFIRMATION_POLL_MS);
        }
        checkDeadline();
        throw new PerpsOperationError('feeUnavailable', 'previous transaction not confirmed');
    };

    const sign = async (payload: OpPayload, fee: Fee, nonce: bigint): Promise<string> => {
        let error: unknown;
        try {
            const result = await mediator.operation.sign(payload, account, fee, nonce, wallet);
            if (result.isOk && result.value) {
                const data: unknown = JSON.parse(result.value)?.meta?.data;
                if (typeof data === 'string' && data) return data;
            }
            error = result.error;
        } catch (e) {
            error = e;
        }
        throw new PerpsOperationError(
            isChainKitInsufficientFunds(error) ? 'insufficientFunds' : 'signingFailed',
            payload.id,
            error
        );
    };

    if (
        operation.payloads.some(payload => !args.saved.some(step => step.payloadId === payload.id))
    ) {
        await validate();
    }
    let nonce = args.saved.length > 0 ? BigInt(args.saved[0].nonce) : await readNonce();
    const hashes: string[] = [];
    for (const payload of operation.payloads) {
        let step = args.saved.find(saved => saved.payloadId === payload.id);
        if (step) {
            nonce = BigInt(step.nonce);
        } else {
            checkDeadline();
            if (args.saved.length > 0) {
                const current = await readNonce();
                if (current > nonce) nonce = current;
            }
            let fee: Fee;
            try {
                fee = await feeOf(mediator, payload, account);
            } catch (e) {
                const previous = hashes[hashes.length - 1];
                if (!previous) throw e;
                await waitForConfirmation(previous);
                fee = await feeOf(mediator, payload, account);
            }
            checkDeadline();
            checkAuthorization(args.payloadsJson, payload.id, nonce);
            const data = await sign(payload, fee, nonce);
            step = {
                payloadId: payload.id,
                nonce: nonce.toString(),
                data,
                hash: hashOf(source.network, data),
                acknowledged: false,
                broadcastAttempted: false
            };
            checkDeadline();
            await persist(step);
        }
        if (!step.acknowledged) {
            step = await deliverStep({
                mediator,
                account,
                network: source.network,
                step,
                checkDeadline,
                persist,
                now
            });
        }
        if (!step.hash) throw new PerpsOperationError('malformed', payload.id);
        hashes.push(step.hash);
        nonce += 1n;
    }
    return hashes;
};

/**
 * Sends again the signed steps the node never acknowledged, in the order of
 * the operation's payloads, with the bytes kept from before their first
 * broadcast: the same nonce or seqno, so a step already taken cannot pay
 * twice. A step whose hash is known is first looked for on chain. Signs
 * nothing, so it needs no keys.
 */
export const rebroadcastPerpsSteps = async (args: {
    operationId: string;
    payloadsJson: string;
    source: PerpsOperationSource;
    expiresAtMs: number;
    saved: readonly PerpsSignedStep[];
    persist: (step: PerpsSignedStep) => Promise<void>;
    now?: () => number;
}): Promise<void> => {
    const { source, persist } = args;
    const now = args.now ?? Date.now;
    const checkDeadline = () => {
        if (args.expiresAtMs <= now()) throw new PerpsOperationError('quoteExpired');
    };

    await loadChainkit();
    const mediator = await getChainKitMediator(source.network);
    const account = accountOf(source);
    // A TON message has no hash to look up before it lands, but its seqno is
    // spent once it does: a wallet already past it needs no second send.
    const nextTonSeqno =
        source.network === 'ton'
            ? await mediator.account
                  .estimateNonce(account)
                  .then(result => (result.isOk ? result.value ?? undefined : undefined))
                  .catch(() => undefined)
            : undefined;
    for (const payload of parse(args.operationId, args.payloadsJson).payloads) {
        const step = args.saved.find(saved => saved.payloadId === payload.id);
        if (!step || step.acknowledged) continue;
        if (nextTonSeqno !== undefined && nextTonSeqno > BigInt(step.nonce)) {
            await persist({ ...step, broadcastAttempted: true, acknowledged: true });
            continue;
        }
        const state = step.hash ? await transactionState(mediator, account, step.hash) : undefined;
        if (step.hash && (state === 'confirmed' || state === 'pending')) {
            await persist({ ...step, broadcastAttempted: true, acknowledged: true });
            continue;
        }
        await deliverStep({
            mediator,
            account,
            network: source.network,
            step,
            checkDeadline,
            persist,
            now
        });
    }
};
