import BigNumber from 'bignumber.js';

import {
    DepositQuote,
    DepositQuoteFromJSON,
    DepositQuoteRequest
} from '../../../perpsApiGenerated';
import { PerpsApi, PerpsApiError, toPerpsApiError } from '../perpsApi';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import { checkPerpsDepositTerms } from './perpsDepositTerms';
import { perpsServerClock } from '../trading/perpsServerClock';
import {
    PerpsDepositQuote,
    PerpsDepositQuoteError,
    readPerpsDepositQuote
} from './perpsDepositQuote';
import {
    fundingDeclaredAmount,
    PERPS_GATEWAY_MINIMUM_USDC_UNITS,
    PERPS_USDC_DECIMALS
} from './perpsFundingAmount';

export interface PerpsDepositQuoteInput {
    sourceAssetId: string;
    /** The budget, in the asset's smallest unit. */
    sourceAmountUnits: bigint;
    /** The wallet's address on the source chain. */
    senderAddress: string;
    /** The wallet's Ethereum address, whose Lighter account is credited. */
    beneficiary: string;
    /** The backend's signed contract list; a deposit that names one of its addresses is refused without it. */
    security: PerpsSecurityConfig | undefined;
    /** The sender's wallet of the jetton, for a deposit from TON; a swap deposit is refused without it. */
    tonJettonWallet?: string;
}

/** The quote as the generated client decodes it, with the payload array of the response body beside it. */
export const requestPerpsDepositQuote = async (
    api: PerpsApi,
    request: DepositQuoteRequest,
    signal?: AbortSignal
): Promise<{ quote: DepositQuote; rawPayloads: unknown }> => {
    let body: unknown;
    try {
        const response = await api.funding.quoteDepositRaw(
            { depositQuoteRequest: request },
            { signal }
        );
        body = await response.raw.json();
    } catch (e) {
        throw await toPerpsApiError(e);
    }
    const operation = (body as { operation?: { payloads?: unknown } } | null)?.operation;
    return { quote: DepositQuoteFromJSON(body), rawPayloads: operation?.payloads };
};

export const perpsDepositQuoteRequest = (input: PerpsDepositQuoteInput): DepositQuoteRequest => ({
    sourceAsset: input.sourceAssetId,
    sourceAmount: input.sourceAmountUnits.toString(),
    senderAddress: input.senderAddress,
    destinationAddress: input.beneficiary
});

/**
 * Prices a deposit and checks the answer, envelope and calls, against the
 * request and the signed contract list. It asks for the payment alone, without a trading key to register:
 * nothing is written and nothing is unlocked, so it can be repeated as the
 * amount is typed.
 */
export const quotePerpsDeposit = async (
    api: PerpsApi,
    input: PerpsDepositQuoteInput,
    signal?: AbortSignal
): Promise<PerpsDepositQuote> => {
    const request = perpsDepositQuoteRequest(input);
    const { quote: quoted, rawPayloads } = await requestPerpsDepositQuote(api, request, signal);
    await perpsServerClock.sync();
    const quote = readPerpsDepositQuote({
        quote: quoted,
        rawPayloads,
        request,
        nowMs: perpsServerClock.signingNowMs(),
        security: input.security
    });
    return {
        ...quote,
        relayPaymentUnits: checkPerpsDepositTerms(quote, {
            security: input.security,
            tonJettonWallet: input.tonJettonWallet
        })
    };
};

/** Why an amount cannot be deposited, in the terms the amount screen names. */
export type PerpsDepositRefusal =
    /** `usd` is the least the route takes now, a decimal string in dollars. */
    (
        | { kind: 'belowMinimum'; usd: string }
        | { kind: 'insufficientBalance' }
        | { kind: 'accountCreationPending' }
        /** The provider will not take a deposit from this wallet's address. */
        | { kind: 'addressBlocked' }
        /** tk-perps does not serve the user's region. */
        | { kind: 'regionRestricted' }
        | { kind: 'expired' }
        /**
         * `cause` tells analytics why there is no quote; the screen shows every
         * failure the same way.
         */
        | { kind: 'failed'; cause?: PerpsDepositFailureCause }
    ) & {
        /** What the service named as the reason, when the refusal comes from its answer. */
        backendCode?: string;
    };

/**
 * `noQuote`: the service will not route the asset, or the quote it answered
 * is not one the contract describes. `serviceUnavailable`: the service or
 * its provider is down for a while, and the same request can pass later.
 */
export type PerpsDepositFailureCause = 'noQuote' | 'serviceUnavailable';

/**
 * Checked after every specific reason, because those can also come marked
 * retryable. A timeout, a rate limit or a 5xx with no readable body is not
 * marked so, hence the statuses.
 */
export const isPerpsServiceUnavailable = (error: PerpsApiError): boolean =>
    error.retryable ||
    (error.httpStatus !== null &&
        (error.httpStatus >= 500 || error.httpStatus === 408 || error.httpStatus === 429));

const gatewayMinimum = (): PerpsDepositRefusal => ({
    kind: 'belowMinimum',
    usd: fundingDeclaredAmount(PERPS_GATEWAY_MINIMUM_USDC_UNITS, PERPS_USDC_DECIMALS)
});

const refusalOfError = (error: unknown): PerpsDepositRefusal => {
    if (error instanceof PerpsDepositQuoteError) {
        if (error.kind === 'belowGatewayMinimum') return gatewayMinimum();
        if (error.kind === 'expired') return { kind: 'expired' };
        // An asset this client cannot pay from is the app's limit, not the quote's.
        if (error.kind === 'unsupportedSourceAsset') return { kind: 'failed' };
        return { kind: 'failed', cause: 'noQuote' };
    }
    if (error instanceof PerpsApiError) {
        if (error.code === 'region_restricted') return { kind: 'regionRestricted' };
        if (error.reason === 'invalid_sender_address') return { kind: 'addressBlocked' };
        // The floor moves with the route's fees, so only the service knows
        // it; it is absent when the service could not price it.
        if (error.reason === 'amount_too_low') {
            return error.minUsdAmount
                ? { kind: 'belowMinimum', usd: error.minUsdAmount }
                : gatewayMinimum();
        }
        // A Bitcoin source is quoted from the sender's own outputs, so the quote reads its balance.
        if (error.reason === 'insufficient_balance') return { kind: 'insufficientBalance' };
        if (error.reason === 'quote_rejected') return { kind: 'failed', cause: 'noQuote' };
        if (error.isAccountCreationPending) return { kind: 'accountCreationPending' };
        if (isPerpsServiceUnavailable(error)) {
            return { kind: 'failed', cause: 'serviceUnavailable' };
        }
    }
    return { kind: 'failed' };
};

export const perpsDepositRefusalOf = (error: unknown): PerpsDepositRefusal => {
    const refusal = refusalOfError(error);
    const backendCode = error instanceof PerpsApiError ? error.reason ?? error.code : undefined;
    return backendCode ? { ...refusal, backendCode } : refusal;
};

/** Gas is priced again when the call is signed, and the base fee can rise 12.5% a block. */
const GAS_FEE_HEADROOM = 1.25;

const roundedDown = (value: BigNumber, decimals: number) =>
    value.decimalPlaces(decimals, BigNumber.ROUND_DOWN);

/**
 * The most of a chain's own coin a deposit can take while the balance still
 * covers its network fee, in whole coins. `fee` prices a deposit of an amount
 * and answers `undefined` when that amount cannot be quoted. `undefined` here
 * means no amount could be priced.
 */
export const perpsDepositCoinLimit = async (
    balance: BigNumber,
    decimals: number,
    fee: (amount: BigNumber) => Promise<BigNumber | undefined>
): Promise<BigNumber | undefined> => {
    // A full-balance Bitcoin transaction may be impossible to quote before its fee is reserved.
    let probe: { amount: BigNumber; fee: BigNumber } | undefined;
    for (const amount of [balance, balance.times(0.9), balance.div(2)]) {
        const rounded = roundedDown(amount, decimals);
        const quoted = rounded.gt(0) ? await fee(rounded) : undefined;
        if (quoted) {
            probe = { amount: rounded, fee: quoted };
            break;
        }
    }
    if (!probe) return undefined;

    const payable = probe.amount.plus(probe.fee.times(GAS_FEE_HEADROOM)).lte(balance)
        ? probe.amount
        : new BigNumber(0);
    let candidate = BigNumber.max(balance.minus(probe.fee.times(GAS_FEE_HEADROOM)), 0);
    for (let attempt = 0; attempt < 3; attempt++) {
        const rounded = roundedDown(candidate, decimals);
        if (rounded.lte(0)) return new BigNumber(0);
        const actual = await fee(rounded);
        if (!actual) {
            // A Bitcoin balance can count outputs this payment cannot spend,
            // so a quote refuses an amount the balance covers: the limit
            // settles on the largest amount it still quotes.
            return largestPayable(payable, rounded, balance, decimals, fee);
        }
        if (rounded.plus(actual).lte(balance)) return rounded;
        candidate = BigNumber.max(balance.minus(actual.times(GAS_FEE_HEADROOM)), 0);
    }
    return undefined;
};

const largestPayable = async (
    payable: BigNumber,
    refused: BigNumber,
    balance: BigNumber,
    decimals: number,
    fee: (amount: BigNumber) => Promise<BigNumber | undefined>
): Promise<BigNumber | undefined> => {
    let low = payable;
    let high = refused;
    for (let attempt = 0; attempt < 3; attempt++) {
        const middle = roundedDown(low.plus(high).div(2), decimals);
        if (middle.lte(low)) break;
        const actual = await fee(middle);
        if (actual && middle.plus(actual.times(GAS_FEE_HEADROOM)).lte(balance)) {
            low = middle;
        } else {
            high = middle;
        }
    }
    return low.gt(0) ? low : undefined;
};
