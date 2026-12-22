import {
    Configuration,
    CrosschainApi,
    CrossSwapAggregator,
    CrossSwapExactType,
    ResponseError,
    SwapApi
} from '../swapsApiGenerated';
import type {
    CrossSwapApprovalMode,
    CrossSwapAsset as CrossSwapAssetApi,
    CrossSwapPrepareV3,
    CrossSwapProviderError,
    CrossSwapProviderErrorCode,
    CrossSwapQuoteRequest,
    CrossSwapQuoteV3,
    CrossSwapQuotedRoute,
    OmnistonSwapMessages,
    SwapAsset
} from '../swapsApiGenerated';
import { joinUrl, removeLastSlash } from '../utils/url';
import { decodeCrossSwapJson, extraQueryMiddleware, swapsApiConfiguration } from './client';

export { decodeCrossSwapJson, encodeCrossSwapJson } from './client';

const crosschainApi = (
    baseUrl: string,
    query: Record<string, string> = {},
    verbatim?: ReadonlySet<string>
): CrosschainApi => new CrosschainApi(swapsApiConfiguration(baseUrl, query, verbatim));

/**
 * A swap asset as consumers see it. The wire model carries no chain field:
 * `asset_id` is canonical and starts with `{chain}/{network}`, so `chainId`
 * is derived once here instead of re-split at every use.
 */
export type CrossSwapAsset = CrossSwapAssetApi & { chainId: string };

export const normalizeCrossSwapAsset = (asset: CrossSwapAssetApi): CrossSwapAsset => ({
    ...asset,
    chainId: asset.assetId.split('/').slice(0, 2).join('/')
});

export async function fetchCrossSwapAssets(
    baseUrl: string,
    params: { q?: string; limit?: number; chain?: string } = {},
    query: Record<string, string> = {}
): Promise<CrossSwapAsset[]> {
    const response = await crosschainApi(baseUrl, query).listCrossSwapAssets(params);
    return response.assets.map(normalizeCrossSwapAsset);
}

export interface CrossSwapDefaultPair {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
}

/** Slippage presets for one source chain, in basis points. */
export interface CrossSwapSlippageOptions {
    optionsBps: number[];
    defaultBps: number;
}

export interface CrossSwapConfig {
    defaultPair: CrossSwapDefaultPair;
    /**
     * Keyed by the source asset's chain code — the first segment of its
     * asset id (`ton`, `eth`, `bsc`, …). Chains the backend leaves out fall
     * back to the client's own presets.
     */
    slippages: Record<string, CrossSwapSlippageOptions>;
}

const isBpsList = (value: unknown): value is number[] =>
    Array.isArray(value) && value.length > 0 && value.every(v => Number.isInteger(v) && v >= 0);

function normalizeSlippages(raw: unknown): Record<string, CrossSwapSlippageOptions> {
    if (typeof raw !== 'object' || raw === null) return {};
    const result: Record<string, CrossSwapSlippageOptions> = {};
    for (const [chain, options] of Object.entries(raw as Record<string, unknown>)) {
        const { optionsBps, defaultBps } = (options ?? {}) as {
            optionsBps?: unknown;
            defaultBps?: unknown;
        };
        if (!isBpsList(optionsBps) || !Number.isInteger(defaultBps)) continue;
        result[chain] = { optionsBps, defaultBps: defaultBps as number };
    }
    return result;
}

/**
 * Wallet-scoped swap config: the pair the form opens with plus per-chain
 * slippage presets. Either side of the pair can be pinned (`fromAssetId` /
 * `toAssetId`) and the backend fills in the other — what puts a same-chain
 * stablecoin opposite a tapped token rather than the global default.
 * Hand-written so the slippage map is validated entry by entry rather than
 * trusted as typed: a malformed chain entry falls back to client presets
 * instead of failing the whole config.
 */
export async function fetchCrossSwapConfig(
    baseUrl: string,
    walletId: string,
    selection: { fromAssetId?: string; toAssetId?: string },
    query: Record<string, string> = {}
): Promise<CrossSwapConfig> {
    const url = new URL(
        `${removeLastSlash(baseUrl)}/v2/crosschain/${encodeURIComponent(walletId)}/config`
    );
    if (selection.fromAssetId) url.searchParams.set('from_asset_id', selection.fromAssetId);
    if (selection.toAssetId) url.searchParams.set('to_asset_id', selection.toAssetId);
    for (const [key, value] of Object.entries(query)) {
        if (!url.searchParams.has(key)) url.searchParams.set(key, value);
    }
    const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!response.ok) {
        throw new Error(`Cross-swap config request failed with status ${response.status}`);
    }
    const body = decodeCrossSwapJson(await response.json()) as {
        swapPair?: { sourceAsset?: CrossSwapAssetApi; destinationAsset?: CrossSwapAssetApi };
        slippages?: unknown;
    };
    const pair = body.swapPair;
    if (!pair?.sourceAsset || !pair.destinationAsset) {
        throw new Error('Cross-swap config carries no default pair');
    }
    return {
        defaultPair: {
            sourceAsset: normalizeCrossSwapAsset(pair.sourceAsset),
            destinationAsset: normalizeCrossSwapAsset(pair.destinationAsset)
        },
        slippages: normalizeSlippages(body.slippages)
    };
}

/**
 * Quote or prepare failure with the backend's stable machine-readable
 * `code` preserved (e.g. `pair_not_allowed` — the direction is refused
 * outright, so the UI must show "pair unavailable", not "change the
 * amount"). `code` is `undefined` for transport failures and codeless bodies.
 */
export class CrossSwapQuoteError extends Error {
    constructor(message: string, readonly code?: string) {
        super(message);
        this.name = 'CrossSwapQuoteError';
    }
}

export function isPairNotAllowedError(error: unknown): boolean {
    return error instanceof CrossSwapQuoteError && error.code === 'pair_not_allowed';
}

export function crossSwapErrorCode(error: unknown): string | undefined {
    return error instanceof CrossSwapQuoteError ? error.code : undefined;
}

/**
 * A quote that yielded no route usually carries one error per aggregator
 * (and per protocol within an aggregator), so the code the user is told
 * about is the most actionable one rather than whichever arrived first.
 * Mirrors the native apps' ordering. `undefined` when there are no errors.
 */
const PROVIDER_ERROR_PRIORITY: CrossSwapProviderErrorCode[] = [
    'wallet_screened',
    'country_blocked',
    'min_amount_not_met',
    'insufficient_balance',
    'no_route',
    'asset_not_supported',
    'provider_unavailable',
    'provider_error'
];

export function crossSwapProviderErrorCode(
    errors: CrossSwapProviderError[] | undefined
): CrossSwapProviderErrorCode | undefined {
    if (!errors?.length) return undefined;
    const codes = new Set(errors.map(e => e.code));
    return PROVIDER_ERROR_PRIORITY.find(code => codes.has(code)) ?? 'provider_error';
}

async function toCrossSwapQuoteError(e: unknown): Promise<CrossSwapQuoteError> {
    if (e instanceof ResponseError) {
        try {
            const body: { error?: string; code?: string } = await e.response.clone().json();
            return new CrossSwapQuoteError(body.error ?? e.message, body.code);
        } catch {
            return new CrossSwapQuoteError(e.message);
        }
    }
    return new CrossSwapQuoteError(e instanceof Error ? e.message : String(e));
}

/**
 * The part of a quote request the native apps hold constant. No aggregator
 * list is sent, as on Android: the backend then runs its own fan-out and
 * fallbacks between partners, and naming aggregators would switch those
 * off. A deposit address is requested for every non-TON source: SwapsXYZ
 * then answers with a plain-transfer route that needs no token approval, at
 * a worse rate than a router swap and with a provider minimum; a TON source
 * gets a full payload instead because the deposit variant routes it over a
 * pricier bridge.
 */
export const crossSwapQuoteRequestOptions = (
    sourceChainId: string
): Pick<CrossSwapQuoteRequest, 'returnDepositAddress'> => ({
    returnDepositAddress: sourceChainId.split('/')[0] !== 'ton'
});

export interface CrossSwapQuoteRequestArgs {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
    senderAddress: string;
    recipientAddress: string;
    slippageBps: number;
    /** Base units to pay; the typed side unless `destinationAmount` is set. */
    sourceAmount?: string;
    /** Base units to receive; when set, the quote is by output and `sourceAmount` is ignored. */
    destinationAmount?: string;
    isMax?: boolean;
}

/**
 * The quote request for the typed side. By output it carries the amount to
 * receive and no source amount; MAX applies only to the amount to pay.
 */
export const buildCrossSwapQuoteRequest = (
    args: CrossSwapQuoteRequestArgs
): CrossSwapQuoteRequest | undefined => {
    const exactOutput = args.destinationAmount !== undefined;
    if (!(exactOutput ? args.destinationAmount : args.sourceAmount)) return undefined;
    return {
        sourceAsset: args.sourceAsset.assetId,
        ...(exactOutput
            ? { destinationAmount: args.destinationAmount }
            : { sourceAmount: args.sourceAmount }),
        destinationAsset: args.destinationAsset.assetId,
        senderAddress: args.senderAddress,
        recipientAddress: args.recipientAddress,
        slippageBps: args.slippageBps,
        exactType: exactOutput ? CrossSwapExactType.ExactOutput : CrossSwapExactType.ExactInput,
        ...(args.isMax && !exactOutput && { isMax: true }),
        ...crossSwapQuoteRequestOptions(args.sourceAsset.chainId)
    };
};

/**
 * Only swaps.xyz quotes by output amount, so the receive amount is typed
 * only for a pair whose two assets both list it.
 */
export const supportsExactOutput = (source: CrossSwapAsset, destination: CrossSwapAsset): boolean =>
    [source, destination].every(asset =>
        asset.supportedAggregators.includes(CrossSwapAggregator.Swapsxyz)
    );

/**
 * The one route a quote is priced and sent with, as the native apps pick it:
 * the first live one in the backend's order, which is its provider policy. A
 * route of an aggregator that screened the wallet is priced but can't be
 * signed, so it is passed over. Route tags are not consulted.
 */
export const preferredCrossSwapRoute = (
    quote: Pick<CrossSwapQuoteV3, 'routes' | 'providerErrors'> | undefined,
    now = Date.now()
): CrossSwapQuotedRoute | undefined => {
    const screened = new Set(
        quote?.providerErrors
            ?.filter(error => error.code === 'wallet_screened')
            .map(error => error.aggregator)
    );
    return quote?.routes.find(
        route => new Date(route.dateExpire).getTime() > now && !screened.has(route.aggregator)
    );
};

const QUOTE_REFRESH_MS = 60_000;
const QUOTE_REFRESH_MIN_MS = 5_000;
const EMPTY_QUOTE_REFRESH_MS = 30_000;
const ROUTE_EXPIRY_MARGIN_MS = 5_000;

/**
 * How long after `updatedAt` a quote is asked for again: once a minute, or just before its route
 * expires. A quote without a route is asked again sooner, and never when the wallet was screened.
 */
export const crossSwapQuoteRefreshDelay = (
    quote: Pick<CrossSwapQuoteV3, 'routes' | 'providerErrors'> | undefined,
    updatedAt: number
): number | false => {
    const route = preferredCrossSwapRoute(quote, updatedAt);
    if (!route) {
        return crossSwapProviderErrorCode(quote?.providerErrors) === 'wallet_screened'
            ? false
            : EMPTY_QUOTE_REFRESH_MS;
    }
    const lifetime = new Date(route.dateExpire).getTime() - ROUTE_EXPIRY_MARGIN_MS - updatedAt;
    return Math.max(Math.min(lifetime, QUOTE_REFRESH_MS), QUOTE_REFRESH_MIN_MS);
};

/** How soon a quote that failed to refresh is asked for again while the last one still stands. */
export const CROSS_SWAP_QUOTE_RETRY_MS = 5_000;

export async function createCrossSwapQuote(
    baseUrl: string,
    request: CrossSwapQuoteRequest,
    query: Record<string, string> = {},
    walletId?: string,
    userId?: string
): Promise<CrossSwapQuoteV3> {
    try {
        return await crosschainApi(baseUrl, query).createCrossSwapQuoteV3({
            crossSwapQuoteRequest: request,
            xWalletID: walletId,
            f: userId
        });
    } catch (e) {
        throw await toCrossSwapQuoteError(e);
    }
}

/**
 * One payload of a prepared operation in the backend's own spelling
 * (`chain_id`, and snake_case keys inside `meta`), which is what chain-kit's
 * operation parser reads.
 */
export interface CrossSwapWirePayload {
    id: string;
    type: string;
    chain_id: string;
    version: number;
    fee?: unknown;
    meta: Record<string, unknown>;
    amount_editable?: boolean;
}

export interface CrossSwapWireOperation {
    id: string;
    payloads: CrossSwapWirePayload[];
}

/**
 * A prepared route. Its `operation` is left as the backend sent it: the
 * client's camelCase translation of response keys is not reversible for
 * every key a payload's meta may hold, and chain-kit signs what it parses.
 */
export type CrossSwapPrepared = Omit<CrossSwapPrepareV3, 'operation'> & {
    operation: CrossSwapWireOperation;
};

const VERBATIM_PREPARE_KEYS: ReadonlySet<string> = new Set(['operation']);

export async function prepareCrossSwapRoute(
    baseUrl: string,
    routeId: string,
    approvalMode: CrossSwapApprovalMode,
    query: Record<string, string> = {},
    walletId?: string,
    userId?: string,
    batteryPaysGas = false
): Promise<CrossSwapPrepared> {
    try {
        const prepared = await crosschainApi(
            baseUrl,
            query,
            VERBATIM_PREPARE_KEYS
        ).prepareCrossSwapRouteV3({
            routeId,
            prepareCrossSwapRouteV3Request: batteryPaysGas
                ? { approvalMode, batteryPaysGas }
                : { approvalMode },
            xWalletID: walletId,
            f: userId
        });
        const result = prepared as unknown as Partial<CrossSwapPrepared> | undefined;
        // The summary and the payloads are read unguarded by everything that shows or signs the swap.
        if (!result?.humanSummary || !Array.isArray(result.operation?.payloads)) {
            throw new Error('Malformed prepare response');
        }
        return result as CrossSwapPrepared;
    } catch (e) {
        throw await toCrossSwapQuoteError(e);
    }
}

export async function fetchSwapAssets(
    baseUrl: string,
    params: { q?: string; limit?: number } = {},
    query: Record<string, string> = {}
): Promise<SwapAsset[]> {
    return new SwapApi(
        new Configuration({
            basePath: removeLastSlash(baseUrl),
            middleware: [extraQueryMiddleware(query)]
        })
    ).swapAssets(params);
}

const QUOTE_TIMEOUT_MS = 10_000;

export function subscribeToOmnistonStream(params: {
    baseUrl: string;
    fromAsset: string;
    toAsset: string;
    fromAmount: string;
    userAddress: string;
    slippageBps?: number;
    query?: Record<string, string>;
    onQuote: (confirmation: OmnistonSwapMessages) => void;
    onError: (error: Error) => void;
    signal?: AbortSignal;
}): { close: () => void } {
    const url = new URL(joinUrl(params.baseUrl, '/v2/swap/omniston/stream'));
    url.searchParams.set('fromAsset', params.fromAsset);
    url.searchParams.set('toAsset', params.toAsset);
    url.searchParams.set('fromAmount', params.fromAmount);
    url.searchParams.set('userAddress', params.userAddress);
    if (params.slippageBps !== undefined) {
        url.searchParams.set('slippage', String(params.slippageBps));
    }
    for (const [key, value] of Object.entries(params.query ?? {})) {
        if (!url.searchParams.has(key)) {
            url.searchParams.set(key, value);
        }
    }

    const eventSource = new EventSource(url.toString());
    let quoteTimeoutId: ReturnType<typeof setTimeout> | undefined;

    const onMessage = (event: MessageEvent<string>) => {
        try {
            const data = JSON.parse(event.data);

            if (data.type === 'connected') {
                quoteTimeoutId = setTimeout(() => {
                    close();
                    params.onError(new Error('Quote request timed out'));
                }, QUOTE_TIMEOUT_MS);
                return;
            }

            clearTimeout(quoteTimeoutId);

            if (data.error) {
                close();
                params.onError(new Error(data.error));
                return;
            }

            params.onQuote(data as OmnistonSwapMessages);
        } catch (e) {
            clearTimeout(quoteTimeoutId);
            close();
            params.onError(e instanceof Error ? e : new Error('Failed to parse SSE message'));
        }
    };

    const onError = () => {
        close();
        params.onError(new Error('SSE connection closed'));
    };

    eventSource.addEventListener('message', onMessage);
    eventSource.addEventListener('error', onError);

    const close = () => {
        clearTimeout(quoteTimeoutId);
        eventSource.removeEventListener('message', onMessage);
        eventSource.removeEventListener('error', onError);
        eventSource.close();
    };

    if (params.signal) {
        if (params.signal.aborted) {
            close();
        } else {
            params.signal.addEventListener('abort', close, { once: true });
        }
    }

    return { close };
}
