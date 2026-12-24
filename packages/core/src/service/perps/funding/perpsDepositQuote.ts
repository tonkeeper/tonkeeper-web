import BigNumber from 'bignumber.js';

import type { DepositQuote, DepositQuoteRequest, PayloadFee } from '../../../perpsApiGenerated';
import { ChainKitNetwork } from '../../chainkit/chainKitClient';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import { fundingIntegerUnits, PERPS_GATEWAY_MINIMUM_USDC_UNITS } from './perpsFundingAmount';
import {
    fundingChainId,
    fundingNetworkOfChainId,
    isEvmPayloadNetwork,
    parsePerpsFundingAssetId,
    PerpsFundingAssetId,
    PERPS_USDC_ETHEREUM_ASSET_ID,
    PERPS_USDC_SOURCE_ASSET_IDS,
    sameFundingAddress
} from './perpsFundingAssetId';

export type PerpsDepositQuoteErrorKind =
    | 'expired'
    | 'echoMismatch'
    | 'beneficiaryMismatch'
    | 'unexpectedTargetAsset'
    | 'malformedAmount'
    /** The deposit is exact, so `min_amount` and `amount` disagreeing is not the quote the contract describes. */
    | 'inexactDeposit'
    | 'belowGatewayMinimum'
    /** A direct deposit credits exactly what is sent, so the backend's figure must be the entered one. */
    | 'directAmountMismatch'
    | 'unsupportedSourceAsset'
    | 'missingTracking'
    | 'malformedOperation'
    | 'approvalWithoutMain'
    | 'payloadChainMismatch'
    | 'malformedPayload'
    /** A TON send mode asking for more than the payload's own `value`. */
    | 'unboundedSendMode'
    /** A TON message field the contract does not ask for, or one outside the bounds a deposit uses. */
    | 'unexpectedTonField'
    | 'overspend'
    /** A quote to send is not a preview; a preview is a key registration's, signatures only. */
    | 'unexpectedPreview'
    | 'malformedKeyRegistration'
    | 'unexpectedProvider';

export class PerpsDepositQuoteError extends Error {
    constructor(readonly kind: PerpsDepositQuoteErrorKind, detail?: string) {
        super(`perps deposit quote: ${kind}${detail ? ` (${detail})` : ''}`);
        this.name = 'PerpsDepositQuoteError';
    }
}

/**
 * Who fills the deposit: `direct` pays Lighter's gateway from the wallet,
 * `relay` is the cross-chain aggregator, `funxyz` Lighter's own bridge. Each
 * is signed in one known shape, so a provider this client does not know is
 * refused.
 */
export type PerpsDepositProvider = 'direct' | 'relay' | 'funxyz' | 'omniston';

const PROVIDERS: readonly string[] = ['direct', 'relay', 'funxyz', 'omniston'];

/** `directGateway` is USDC on Ethereum paid into Lighter's gateway; anything else is a fill to follow. */
export type PerpsDepositRoute = 'directGateway' | 'crosschainSwap';

/**
 * The EIP-7702 authorization a folded deposit carries: from this transaction
 * on, the sender's address runs `address`'s code, and keeps it afterwards.
 */
export interface PerpsDepositDelegation {
    readonly chainId: number;
    readonly address: string;
    readonly nonce: number;
}

export type PerpsDepositPayloadKind =
    | 'approval'
    | 'main'
    /** An ERC-7821 `execute` the sender sends to itself, running the approval and the payment as one transaction. */
    | 'batch'
    /** A transaction the backend built whole, signed as it stands: on Bitcoin a PSBT. */
    | 'prebuilt';

export interface PerpsDepositQuotePayload {
    readonly payloadId: string;
    readonly kind: PerpsDepositPayloadKind;
    readonly chainId: string;
    /** Empty on a prebuilt transaction. */
    readonly to: string;
    /**
     * What the chain's own transaction carries, in smallest units. Unset on
     * a prebuilt transaction: its spend is in the PSBT's outputs, which this
     * reader does not open, so the budget check leaves it out.
     */
    readonly valueUnits?: bigint;
    /** EVM and Tron calldata as `0x` hex, a TON body as a base64 BOC, a PSBT as base64. */
    readonly data?: string;
    readonly mode?: number;
    readonly gasLimitUnits?: string;
    readonly delegation?: PerpsDepositDelegation;
}

export interface PerpsDepositProviderFees {
    readonly destinationGasUsd: BigNumber;
    readonly providerUsd: BigNumber;
}

/**
 * A quote the client has checked against its own request. The backend states
 * what will be credited, but the wallet signs the payloads, so the terms are
 * verified before anything is shown as an offer.
 */
export interface PerpsDepositQuote {
    readonly quoteId: string;
    readonly route: PerpsDepositRoute;
    readonly provider: PerpsDepositProvider;
    readonly expiresAtMs: number;
    readonly sourceAsset: PerpsFundingAssetId;
    readonly sourceAmountUnits: bigint;
    readonly sender: string;
    /** The wallet's own Ethereum address, as this client asked to have credited. */
    readonly beneficiary: string;
    /** USDC units credited to the perps account. */
    readonly depositAmountUnits: bigint;
    readonly operationId: string;
    /**
     * The payload array exactly as the backend sent it, as JSON. What is
     * signed is parsed from these bytes again, so it is the same operation
     * the quote was checked against.
     */
    readonly payloadsJson: string;
    readonly payloads: readonly PerpsDepositQuotePayload[];
    readonly executionId?: string;
    /** Whether Lighter knows no account for the beneficiary yet; unset when it did not answer in time. */
    readonly accountUninitialized?: boolean;
    readonly estimatedDurationSeconds?: number;
    /** Unset once one fee is unreadable: a partial sum would understate them. */
    readonly providerFees?: PerpsDepositProviderFees;
    /** The source chain's fee as the payloads state it, in the chain coin's units; unset once any payload is unpriced. */
    readonly quotedNetworkFeeUnits?: bigint;
    /** What the aggregator's depository is paid, in the source asset's units; unset on other routes. */
    readonly relayPaymentUnits?: bigint;
}

/** Where the Hermes delegate runs, for a batch that signs no delegation and so needs no signed block. */
const HERMES_NETWORKS: ReadonlySet<ChainKitNetwork> = new Set(['eth', 'bsc', 'arb', 'base']);

/** The most TON the messages of a jetton deposit may carry for gas. */
const MAX_TON_TOKEN_MESSAGES_GAS_UNITS = 2_000_000_000n;

const APPROVE_SELECTOR = '095ea7b3';

/**
 * On TON the send mode is spending authority of its own: `+128` hands over
 * the whole wallet balance, `+64` the whole inbound value, `+32` deletes the
 * wallet once empty. What is left (pay the fee separately, ignore action
 * errors) spends exactly the payload's own `value`.
 */
const ALLOWED_SEND_MODE_FLAGS = 1 | 2;

/** The furthest a TON message may be valid for, from the moment it is quoted. */
const MAX_TON_MESSAGE_VALIDITY_SECONDS = 600;

const units = (value: unknown, field: string): bigint => {
    try {
        return fundingIntegerUnits(value as string);
    } catch {
        throw new PerpsDepositQuoteError('malformedAmount', field);
    }
};

export const perpsDepositProviderFeesOf = (
    quote: DepositQuote
): PerpsDepositProviderFees | undefined => {
    let destinationGasUsd = new BigNumber(0);
    let providerUsd = new BigNumber(0);
    for (const fee of quote.fees ?? []) {
        const amount = new BigNumber(fee.amountUsd);
        if (!amount.isFinite() || amount.lt(0)) return undefined;
        if (fee.type === 'destination_gas') {
            destinationGasUsd = destinationGasUsd.plus(amount);
        } else {
            providerUsd = providerUsd.plus(amount);
        }
    }
    return { destinationGasUsd, providerUsd };
};

const feeUnitsOf = (fee: PayloadFee | undefined, network: ChainKitNetwork): bigint | undefined => {
    if (!fee || fee.assetId?.toLowerCase() !== `${fundingChainId(network)}/coin`) return undefined;
    try {
        switch (fee.type) {
            case 'value':
                return fundingIntegerUnits(fee.data.amount);
            case 'gas':
                return fundingIntegerUnits(fee.data.limit) * fundingIntegerUnits(fee.data.price);
            case 'eip1559':
                return (
                    fundingIntegerUnits(fee.data.limit) * fundingIntegerUnits(fee.data.maxFeePerGas)
                );
            default:
                return undefined;
        }
    } catch {
        return undefined;
    }
};

const quotedNetworkFeeUnitsOf = (quote: DepositQuote, network: ChainKitNetwork) => {
    let total = 0n;
    for (const payload of quote.operation.payloads) {
        const fee = feeUnitsOf(payload.fee, network);
        if (fee === undefined) return undefined;
        total += fee;
    }
    return total;
};

export interface PerpsDepositTerms {
    sourceAsset: PerpsFundingAssetId;
    budget: bigint;
    expected: bigint;
}

/**
 * The envelope checks every quote answers to: it echoes the request, and
 * credits this wallet in USDC on Ethereum, exactly.
 */
export const perpsDepositTermsOf = (
    quote: DepositQuote,
    request: DepositQuoteRequest,
    nowMs: number
): PerpsDepositTerms => {
    const expiresAtMs = quote.expiresAt?.getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
        throw new PerpsDepositQuoteError('expired');
    }
    const sourceAsset = parsePerpsFundingAssetId(request.sourceAsset);
    if (!sourceAsset) {
        throw new PerpsDepositQuoteError('unsupportedSourceAsset', request.sourceAsset);
    }
    if (quote.input?.assetId?.toLowerCase() !== sourceAsset.raw.toLowerCase()) {
        throw new PerpsDepositQuoteError('echoMismatch', 'source_asset');
    }
    if (quote.input.amount !== request.sourceAmount) {
        throw new PerpsDepositQuoteError('echoMismatch', 'source_amount');
    }
    if (!sameFundingAddress(String(quote.input.address), request.senderAddress)) {
        throw new PerpsDepositQuoteError('echoMismatch', 'sender_address');
    }
    if (!sameFundingAddress(String(quote.output?.address), request.destinationAddress)) {
        throw new PerpsDepositQuoteError('beneficiaryMismatch');
    }
    if (quote.output.assetId?.toLowerCase() !== PERPS_USDC_ETHEREUM_ASSET_ID) {
        throw new PerpsDepositQuoteError('unexpectedTargetAsset', String(quote.output.assetId));
    }

    const budget = units(request.sourceAmount, 'source_amount');
    const expected = units(quote.output.amount, 'expected_amount');
    const minimum = units(quote.output.minAmount, 'min_amount');
    if (expected !== minimum) {
        throw new PerpsDepositQuoteError('inexactDeposit');
    }
    // Native USDC goes in 1:1, so what the user typed is what the minimum applies to, not the backend's figure.
    if (
        expected < PERPS_GATEWAY_MINIMUM_USDC_UNITS ||
        (PERPS_USDC_SOURCE_ASSET_IDS.has(sourceAsset.raw.toLowerCase()) &&
            budget < PERPS_GATEWAY_MINIMUM_USDC_UNITS)
    ) {
        throw new PerpsDepositQuoteError('belowGatewayMinimum', request.sourceAmount);
    }
    return { sourceAsset, budget, expected };
};

type RawRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is RawRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const optionalString = (value: unknown): string | undefined =>
    typeof value === 'string' ? value : undefined;

const malformed = (payloadId: string, reason: string) =>
    new PerpsDepositQuoteError('malformedPayload', `${payloadId}: ${reason}`);

/**
 * The delegate's code runs as the account from then on. Whether it is a
 * contract the wallet may delegate to, on the chain it is for, is decided by
 * the chain library's validation before signing; here only its shape is
 * read. Whether the nonce is the sender's next one only the live account
 * says, so the send checks that.
 */
const readDelegation = (authorization: unknown, payloadId: string): PerpsDepositDelegation => {
    if (!isRecord(authorization)) throw malformed(payloadId, 'authorization');
    const { chainId, address, nonce } = authorization;
    if (
        typeof chainId !== 'number' ||
        !Number.isSafeInteger(chainId) ||
        typeof address !== 'string' ||
        !/^0x[0-9a-fA-F]{40}$/.test(address) ||
        typeof nonce !== 'number' ||
        !Number.isSafeInteger(nonce) ||
        nonce < 1
    ) {
        throw malformed(payloadId, 'authorization');
    }
    return { chainId, address: address.toLowerCase(), nonce };
};

/**
 * The contract names no approval role: every payload is `main`, and an
 * approval is an ERC-20 `approve` sent to the source token itself.
 */
const isApproval = (to: string, data: string | undefined, sourceAsset: PerpsFundingAssetId) =>
    sourceAsset.tokenAddress !== undefined &&
    sameFundingAddress(to, sourceAsset.tokenAddress) &&
    data?.toLowerCase().startsWith(`0x${APPROVE_SELECTOR}`) === true;

const tonField = (meta: RawRecord, ...names: string[]) =>
    names.map(name => meta[name]).find(value => value != null);

const readPayload = (
    raw: unknown,
    sourceAsset: PerpsFundingAssetId,
    sender: string,
    delegatedPayment: boolean,
    security: PerpsSecurityConfig | undefined,
    nowMs: number
): PerpsDepositQuotePayload => {
    if (!isRecord(raw) || typeof raw.id !== 'string') {
        throw new PerpsDepositQuoteError('malformedOperation');
    }
    const payloadId = raw.id;
    const { network } = sourceAsset;
    const chainId = fundingChainId(network);
    if (fundingNetworkOfChainId(String(raw.chain_id)) !== network) {
        throw new PerpsDepositQuoteError('payloadChainMismatch', payloadId);
    }
    // A shape this client was not built for is refused, never guessed at.
    const meta = raw.meta;
    if (raw.version !== 1 || !isRecord(meta)) throw malformed(payloadId, 'meta');

    if (raw.type === 'prebuild') {
        const data = optionalString(meta.data);
        if (network !== 'btc' || !data) throw malformed(payloadId, 'meta');
        return { payloadId, kind: 'prebuilt', chainId, to: '', data };
    }
    if (raw.type !== 'main' || network === 'btc') throw malformed(payloadId, 'meta');

    const to = optionalString(meta.to);
    if (!to) throw malformed(payloadId, 'meta');
    let valueUnits: bigint;
    try {
        valueUnits = fundingIntegerUnits(meta.value as string);
    } catch {
        throw malformed(payloadId, 'value');
    }

    if (network === 'ton') {
        // A message naming a token would be signed as a jetton transfer, not as the message it shows.
        if (
            meta.state_init != null ||
            meta.stateInit != null ||
            meta.token != null ||
            (meta.comment ?? '') !== ''
        ) {
            throw malformed(payloadId, 'meta');
        }
        // The wallet picks the message format and its seqno itself; the quote naming either is not the message it shows.
        if (tonField(meta, 'format', 'seqno') !== undefined) {
            throw new PerpsDepositQuoteError('unexpectedTonField', `${payloadId}: format/seqno`);
        }
        const expireAt = tonField(meta, 'expire_at', 'expireAt');
        if (
            expireAt !== undefined &&
            (typeof expireAt !== 'number' ||
                !Number.isSafeInteger(expireAt) ||
                expireAt <= nowMs / 1000 ||
                expireAt > nowMs / 1000 + MAX_TON_MESSAGE_VALIDITY_SECONDS)
        ) {
            throw new PerpsDepositQuoteError('unexpectedTonField', `${payloadId}: expire_at`);
        }
        // The destination is checked against the signed depository list, so the flag only decides whether a
        // payment the depository refuses comes back; Relay asks for a non-bouncing message.
        const bounce = tonField(meta, 'bounce');
        if (bounce !== undefined && typeof bounce !== 'boolean') {
            throw new PerpsDepositQuoteError('unexpectedTonField', `${payloadId}: bounce`);
        }
        const mode = meta.mode == null ? undefined : meta.mode;
        if (mode !== undefined && (typeof mode !== 'number' || !Number.isInteger(mode))) {
            throw malformed(payloadId, 'mode');
        }
        if (mode !== undefined && (mode & ~ALLOWED_SEND_MODE_FLAGS) !== 0) {
            throw new PerpsDepositQuoteError('unboundedSendMode', `${payloadId}: ${mode}`);
        }
        return {
            payloadId,
            kind: 'main',
            chainId,
            to,
            valueUnits,
            data: optionalString(meta.body),
            mode
        };
    }

    if (network === 'tron' && (meta.memo ?? '') !== '') throw malformed(payloadId, 'meta');
    const rawData = optionalString(meta.data);
    const data =
        network === 'tron' && rawData !== undefined && !rawData.toLowerCase().startsWith('0x')
            ? `0x${rawData}`
            : rawData;
    const authorization = isEvmPayloadNetwork(network)
        ? meta.authorization ?? undefined
        : undefined;

    // A call into the sender's own address runs whatever code it has as the
    // account, so it is read only as the batch a token deposit is folded
    // into where Hermes runs. A delegation rides on that batch, or on a
    // payment that registers the key from Ethereum.
    const isSelfCall = sameFundingAddress(to, sender);
    if (isSelfCall) {
        const hermesRuns = security
            ? security.hermesDelegateChains.has(network)
            : HERMES_NETWORKS.has(network);
        if (!hermesRuns || sourceAsset.tokenAddress === undefined) {
            throw malformed(payloadId, 'self-call');
        }
    } else if (authorization !== undefined && !delegatedPayment) {
        throw malformed(payloadId, 'delegation');
    }

    return {
        payloadId,
        kind: isSelfCall ? 'batch' : isApproval(to, data, sourceAsset) ? 'approval' : 'main',
        chainId,
        to,
        valueUnits,
        data,
        gasLimitUnits: isEvmPayloadNetwork(network) ? optionalString(meta.gas) : undefined,
        delegation:
            authorization === undefined ? undefined : readDelegation(authorization, payloadId)
    };
};

/**
 * Refuses a quote the wallet must not sign. `rawPayloads` is the operation's
 * payload array as the response body carries it: the generated client decodes
 * a payload's meta by guessing its shape, which drops fields, so the meta is
 * read from the body itself. Calldata stays opaque here.
 */
export const readPerpsDepositQuote = (args: {
    quote: DepositQuote;
    rawPayloads: unknown;
    request: DepositQuoteRequest;
    nowMs: number;
    /** The request named a trading key to register with the deposit. */
    registersKey?: boolean;
    /** The signed block a delegation is read against; without it none is accepted. */
    security?: PerpsSecurityConfig;
}): PerpsDepositQuote => {
    const { quote, request } = args;
    const { sourceAsset, budget, expected } = perpsDepositTermsOf(quote, request, args.nowMs);
    if (quote.preview) {
        throw new PerpsDepositQuoteError('unexpectedPreview');
    }

    if (!PROVIDERS.includes(quote.provider)) {
        throw new PerpsDepositQuoteError('unexpectedProvider', String(quote.provider));
    }
    const provider = quote.provider as PerpsDepositProvider;

    // `tracking` is absent exactly when USDC on Ethereum goes straight to the
    // gateway. Anything tracked is a fill to follow, USDC on Ethereum
    // included: Lighter's bridge takes a top-up of an existing account.
    let route: PerpsDepositRoute;
    let executionId: string | undefined;
    if (quote.tracking) {
        if (!quote.tracking.executionId) throw new PerpsDepositQuoteError('missingTracking');
        if (provider === 'direct') {
            throw new PerpsDepositQuoteError('unexpectedProvider', provider);
        }
        route = 'crosschainSwap';
        executionId = quote.tracking.executionId;
    } else {
        if (
            sourceAsset.raw.toLowerCase() !== PERPS_USDC_ETHEREUM_ASSET_ID ||
            provider !== 'direct'
        ) {
            throw new PerpsDepositQuoteError('missingTracking');
        }
        route = 'directGateway';
        if (expected !== budget) {
            throw new PerpsDepositQuoteError('directAmountMismatch', quote.output.amount);
        }
    }

    if (!Array.isArray(args.rawPayloads) || !quote.operation?.id) {
        throw new PerpsDepositQuoteError('malformedOperation');
    }
    // Paid from Ethereum, a fill that registers the key delegates the address
    // in the payment itself: the address it pays from is the one it credits.
    const delegatedPayment =
        args.registersKey === true &&
        route === 'crosschainSwap' &&
        sourceAsset.network === 'eth' &&
        sameFundingAddress(request.senderAddress, request.destinationAddress);
    const payloads = args.rawPayloads.map(raw =>
        readPayload(
            raw,
            sourceAsset,
            request.senderAddress,
            delegatedPayment,
            args.security,
            args.nowMs
        )
    );
    // The client signs only on the source chain, and an approval is worth
    // signing only for a main that follows it.
    if (payloads.length === 0 || payloads[payloads.length - 1].kind === 'approval') {
        throw new PerpsDepositQuoteError('approvalWithoutMain');
    }

    // A coin payment spends the budget through `value`. A token's budget
    // travels in the calldata, and a token source is always an EVM or Tron
    // one, where a transaction pays its fee outside `value`: native value on
    // such a payload is a transfer this quote never asked for.
    // A TON message carries its gas in `value`, and a swap's jetton transfer is read against the budget in its body.
    const nativeBudget =
        sourceAsset.tokenAddress === undefined
            ? budget
            : sourceAsset.network === 'ton'
            ? MAX_TON_TOKEN_MESSAGES_GAS_UNITS
            : 0n;
    const totalValue = payloads.reduce((sum, payload) => sum + (payload.valueUnits ?? 0n), 0n);
    if (totalValue > nativeBudget) {
        throw new PerpsDepositQuoteError('overspend', `${totalValue} > ${nativeBudget}`);
    }

    return {
        quoteId: quote.quoteId,
        route,
        provider,
        expiresAtMs: quote.expiresAt.getTime(),
        sourceAsset,
        sourceAmountUnits: budget,
        sender: request.senderAddress,
        beneficiary: request.destinationAddress,
        depositAmountUnits: expected,
        operationId: quote.operation.id,
        payloadsJson: JSON.stringify(args.rawPayloads),
        payloads,
        executionId,
        accountUninitialized: quote.accountUninitialized,
        estimatedDurationSeconds: quote.estimatedDurationSeconds,
        providerFees: perpsDepositProviderFeesOf(quote),
        quotedNetworkFeeUnits: quotedNetworkFeeUnitsOf(quote, sourceAsset.network)
    };
};
