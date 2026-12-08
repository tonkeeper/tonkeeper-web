import {
    WithdrawQuote,
    WithdrawQuoteFromJSON,
    WithdrawQuoteRequest
} from '../../../perpsApiGenerated';
import { PerpsApi, toPerpsApiError } from '../perpsApi';
import { fundingIntegerUnits } from './perpsFundingAmount';
import { PERPS_USDC_ETHEREUM_ASSET_ID, sameFundingAddress } from './perpsFundingAssetId';

/** Lighter's asset table names USDC 3; route type 0 is the perps collateral balance. */
export const PERPS_LIGHTER_USDC_ASSET_INDEX = 3;
export const PERPS_LIGHTER_PERPS_ROUTE = 0;

/** A renewed quote may pay out this many basis points below the one on screen and still be sent unasked. */
const RENEWAL_TOLERANCE_BPS = 25n;

export type PerpsWithdrawQuoteErrorKind =
    | 'expired'
    | 'mismatch'
    | 'malformed'
    | 'unsafeTransfer'
    | 'notRelayAccount'
    | 'overspend';

export class PerpsWithdrawQuoteError extends Error {
    constructor(readonly kind: PerpsWithdrawQuoteErrorKind, detail?: string) {
        super(`perps withdraw quote: ${kind}${detail ? ` (${detail})` : ''}`);
        this.name = 'PerpsWithdrawQuoteError';
    }
}

/** A withdrawal quote, checked: everything the transfer is signed with comes from here. */
export interface PerpsWithdrawQuote {
    readonly quoteId: string;
    readonly provider: string;
    /** On this device's clock: the quote's lifetime counted from when it was asked. */
    readonly expiresAtMs: number;
    readonly executionId: string;
    readonly destinationAssetId: string;
    readonly recipient: string;
    readonly accountIndex: bigint;
    /** The most that may leave the perps balance, USDC units. */
    readonly budgetUnits: bigint;
    /** What is expected to arrive, in the destination asset's units. */
    readonly outputUnits: bigint;
    /** The least that arrives. */
    readonly minimumOutputUnits: bigint;
    /** The relay's Lighter account. */
    readonly toAccountIndex: bigint;
    readonly transferUnits: bigint;
    /** Lighter's transfer fee, USDC units, taken on top of the transfer. */
    readonly feeUnits: bigint;
    /** 32 bytes, as hex without a prefix. */
    readonly memoHex: string;
    readonly estimatedDurationSeconds?: number;
}

/** What leaves the perps balance: the transfer and Lighter's fee. The budget is only a cap. */
export const perpsWithdrawDebitUnits = (quote: PerpsWithdrawQuote): bigint =>
    quote.transferUnits + quote.feeUnits;

/** The confirmation shows the floor, so a renewal is held to it. */
export const isAcceptablePerpsWithdrawRenewal = (
    renewed: PerpsWithdrawQuote,
    shown: PerpsWithdrawQuote
): boolean =>
    renewed.minimumOutputUnits * 10_000n >=
    shown.minimumOutputUnits * (10_000n - RENEWAL_TOLERANCE_BPS);

type RawRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is RawRecord =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

const units = (value: unknown, field: string): bigint => {
    try {
        return fundingIntegerUnits(String(value));
    } catch {
        throw new PerpsWithdrawQuoteError('malformed', field);
    }
};

const integer = (value: unknown, field: string): bigint => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
        throw new PerpsWithdrawQuoteError('unsafeTransfer', field);
    }
    return BigInt(value);
};

/**
 * Checks a withdrawal quote against the request and the account, and reads
 * the one Lighter transfer it asks for. The payload is read from the raw
 * body: the generated meta union takes the first shape that parses, so a
 * field another chain's meta gains could hand the transfer to the wrong one.
 */
export const readPerpsWithdrawQuote = (args: {
    quote: WithdrawQuote;
    rawPayloads: unknown;
    request: WithdrawQuoteRequest;
    accountIndex: bigint;
    relayAccounts: ReadonlySet<number>;
    requestedAtMs: number;
}): PerpsWithdrawQuote => {
    const { quote, request, accountIndex } = args;
    const lifetimeMs = quote.expiresAt.getTime() - quote.createdAt.getTime();
    if (!(lifetimeMs > 0)) throw new PerpsWithdrawQuoteError('expired');
    if (
        quote.input.assetId.toLowerCase() !== PERPS_USDC_ETHEREUM_ASSET_ID ||
        quote.input.amount !== request.amount ||
        BigInt(quote.input.accountIndex) !== accountIndex
    ) {
        throw new PerpsWithdrawQuoteError('mismatch', 'input');
    }
    if (
        quote.output.assetId.toLowerCase() !== request.destinationAsset.toLowerCase() ||
        !sameFundingAddress(quote.output.address, request.recipientAddress)
    ) {
        throw new PerpsWithdrawQuoteError('mismatch', 'destination');
    }
    const executionId = quote.tracking?.executionId;
    if (!executionId) throw new PerpsWithdrawQuoteError('malformed', 'tracking');

    const budget = units(request.amount, 'budget');
    const output = units(quote.output.amount, 'output');
    const minimum = units(quote.output.minAmount, 'minimum');
    if (budget <= 0n || output <= 0n || minimum <= 0n || minimum > output) {
        throw new PerpsWithdrawQuoteError('malformed', 'amount');
    }

    const payloads = args.rawPayloads;
    if (!Array.isArray(payloads) || payloads.length !== 1) {
        throw new PerpsWithdrawQuoteError('unsafeTransfer', 'payloads');
    }
    const [payload] = payloads as unknown[];
    if (
        !isRecord(payload) ||
        payload.type !== 'main' ||
        payload.version !== 1 ||
        String(payload.chain_id).toLowerCase() !== 'lighter/mainnet' ||
        !isRecord(payload.meta)
    ) {
        throw new PerpsWithdrawQuoteError('unsafeTransfer', 'payload');
    }
    const { meta } = payload;
    const toAccountIndex = integer(meta.to_account_index, 'to_account_index');
    if (
        integer(meta.asset_index, 'asset_index') !== BigInt(PERPS_LIGHTER_USDC_ASSET_INDEX) ||
        integer(meta.from_route_type, 'from_route_type') !== BigInt(PERPS_LIGHTER_PERPS_ROUTE) ||
        integer(meta.to_route_type, 'to_route_type') !== BigInt(PERPS_LIGHTER_PERPS_ROUTE) ||
        toAccountIndex === accountIndex
    ) {
        throw new PerpsWithdrawQuoteError('unsafeTransfer', 'meta');
    }
    if (!args.relayAccounts.has(Number(toAccountIndex))) {
        throw new PerpsWithdrawQuoteError('notRelayAccount');
    }
    const transfer = units(meta.amount, 'transfer amount');
    const fee = units(meta.usdc_fee, 'transfer fee');
    if (transfer <= 0n || transfer + fee > budget) {
        throw new PerpsWithdrawQuoteError('overspend');
    }
    const memo = typeof meta.memo === 'string' ? meta.memo : '';
    if (!/^0x[0-9a-fA-F]{64}$/.test(memo)) {
        throw new PerpsWithdrawQuoteError('unsafeTransfer', 'memo');
    }

    return {
        quoteId: quote.quoteId,
        provider: quote.provider,
        expiresAtMs: args.requestedAtMs + lifetimeMs,
        executionId,
        destinationAssetId: request.destinationAsset,
        recipient: request.recipientAddress,
        accountIndex,
        budgetUnits: budget,
        outputUnits: output,
        minimumOutputUnits: minimum,
        toAccountIndex,
        transferUnits: transfer,
        feeUnits: fee,
        memoHex: memo.slice(2).toLowerCase(),
        estimatedDurationSeconds: quote.estimatedDurationSeconds
    };
};

/** Asks for a withdrawal quote and checks it. */
export const quotePerpsWithdrawal = async (
    api: PerpsApi,
    args: {
        destinationAssetId: string;
        recipient: string;
        budgetUnits: bigint;
        accountIndex: bigint;
        relayAccounts: ReadonlySet<number>;
    },
    signal?: AbortSignal
): Promise<PerpsWithdrawQuote> => {
    const request: WithdrawQuoteRequest = {
        destinationAsset: args.destinationAssetId,
        amount: args.budgetUnits.toString(),
        recipientAddress: args.recipient
    };
    // Timed from the request on this device's clock, which may be off from the server's.
    const requestedAtMs = Date.now();
    let body: unknown;
    try {
        const response = await api.funding.quoteWithdrawRaw(
            { withdrawQuoteRequest: request },
            { signal }
        );
        body = await response.raw.json();
    } catch (e) {
        throw await toPerpsApiError(e);
    }
    const operation = (body as { operation?: { payloads?: unknown } } | null)?.operation;
    return readPerpsWithdrawQuote({
        quote: WithdrawQuoteFromJSON(body),
        rawPayloads: operation?.payloads,
        request,
        accountIndex: args.accountIndex,
        relayAccounts: args.relayAccounts,
        requestedAtMs
    });
};
