import type { Account, ChainMediator, Operation } from '@tonkeeper/chainkit';
import { chainkit } from '../../chains/chainkitLoader';

import type {
    CrossSwapAsset,
    CrossSwapPrepared,
    CrossSwapWirePayload
} from '../../swapsApi/SwapService';
import type { CrossSwapQuotedRoute } from '../../swapsApiGenerated';
import { CrossSwapValidationStatus } from '../../swapsApiGenerated';
import {
    isEvmSwapNetwork,
    isSameAssetId,
    normalizeSwapNetwork,
    sameSwapAddress,
    swapNetworkOf
} from './multichainSwapService';

/** A prepared swap together with the route and options the user confirmed it under. */
export interface MultichainSwapConfirmation {
    sourceAsset: CrossSwapAsset;
    destinationAsset: CrossSwapAsset;
    /** The wallet's own address on the destination chain. */
    destinationAddress: string;
    prepared: CrossSwapPrepared;
    route: CrossSwapQuotedRoute;
    unlimitedApproval: boolean;
    /**
     * The most of the source asset, in base units, the user agreed to pay: the
     * typed amount, or by output the route's maximum. Every payload is held to it.
     */
    spendLimit: bigint;
}

/**
 * The prepared operation is not the swap the user confirmed: it spends more,
 * pays someone else, or does what the confirm screen does not show. It is
 * never signed.
 */
export class SwapOperationRefusedError extends Error {
    constructor(message: string, readonly finding?: string) {
        super(message);
        this.name = 'SwapOperationRefusedError';
    }
}

/** A route is not signed this close to its expiry, so a broadcast never lands on an expired one. */
const EXPIRY_LEAD_MS = 2_000;

const SWAP_PAYLOAD_TYPES: ReadonlySet<string> = new Set(['main', 'prebuild', 'batch']);

export const isPreparedSwapExpired = (prepared: CrossSwapPrepared, now = Date.now()): boolean =>
    new Date(prepared.dateExpire).getTime() - EXPIRY_LEAD_MS <= now;

const payloadNetwork = (payload: CrossSwapWirePayload): string =>
    normalizeSwapNetwork(payload.chain_id.split('/')[0]);

/** A base-unit amount as the backend spells it: a decimal string. A JSON number may have lost digits. */
const wireAmount = (value: unknown): bigint | undefined =>
    typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : undefined;

const requireWireAmount = (value: unknown, field: string, payloadId: string): bigint => {
    const amount = wireAmount(value);
    if (amount === undefined) throw new Error(`Swap payload ${payloadId} has no valid ${field}`);
    return amount;
};

const isJsonObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Holds the prepared route to the one the user confirmed before chain-kit
 * reads it: validated by the backend, not about to expire, every payload a
 * transaction on the source chain, and a summary of the confirmed pair paid
 * to the wallet. An approval past the confirmed spend is refused here unless
 * an unlimited one was asked for; chain-kit counts an exact approval against
 * the spend but only reports an unlimited one.
 */
export const checkPreparedSwap = (swap: MultichainSwapConfirmation, now = Date.now()): void => {
    const { prepared, route } = swap;
    if (prepared.validationStatus !== CrossSwapValidationStatus.Validated) {
        throw new Error(`Swap route ${prepared.routeId} is not validated`);
    }
    if (isPreparedSwapExpired(prepared, now)) {
        throw new Error(`Swap route ${prepared.routeId} has expired`);
    }
    if (prepared.routeId !== route.routeId || prepared.aggregator !== route.aggregator) {
        throw new SwapOperationRefusedError('The prepared swap is not the confirmed route');
    }
    if (prepared.operation.id !== prepared.routeId) {
        throw new SwapOperationRefusedError('The prepared operation is for another route');
    }
    const { payloads } = prepared.operation;
    if (payloads.length === 0) throw new Error('Swap route has no payloads');
    const network = swapNetworkOf(swap.sourceAsset.chainId);
    for (const payload of payloads) {
        if (!SWAP_PAYLOAD_TYPES.has(payload.type)) {
            throw new SwapOperationRefusedError(`Swap payload ${payload.id} is a ${payload.type}`);
        }
        if (payloadNetwork(payload) !== network) {
            throw new SwapOperationRefusedError(`Swap payload ${payload.id} targets another chain`);
        }
        // chain-kit signs a Bitcoin transfer without its memo, and the provider can't match a
        // deposit that lost it.
        if (
            network === 'btc' &&
            typeof payload.meta.memo === 'string' &&
            payload.meta.memo.trim()
        ) {
            throw new SwapOperationRefusedError(`Swap payload ${payload.id} needs a memo`);
        }
    }

    const summary = prepared.humanSummary;
    if (!isSameAssetId(summary.spendAsset, swap.sourceAsset.assetId)) {
        throw new SwapOperationRefusedError('The prepared swap spends another asset');
    }
    if (!isSameAssetId(summary.receiveAsset, swap.destinationAsset.assetId)) {
        throw new SwapOperationRefusedError('The prepared swap receives another asset');
    }
    if (
        summary.recipientAddress !== undefined &&
        !sameSwapAddress(
            swap.destinationAsset.chainId,
            summary.recipientAddress,
            swap.destinationAddress
        )
    ) {
        throw new SwapOperationRefusedError('The prepared swap pays another recipient');
    }
    if (!swap.unlimitedApproval && summary.approvalAmount !== undefined) {
        const approved = requireWireAmount(
            summary.approvalAmount,
            'approval amount',
            route.routeId
        );
        if (approved > swap.spendLimit) {
            throw new SwapOperationRefusedError('The prepared swap approves more than confirmed');
        }
    }
};

/** The rent a Solana account keeps unless it is emptied: the chain refuses a transfer that leaves less, but not nothing. */
const SOLANA_RENT_EXEMPT_LAMPORTS = 650_240n;

/** What the coin account on `chainId` has to keep after a swap that does not empty it. */
export const swapMinimumLeftover = (chainId: string): bigint =>
    swapNetworkOf(chainId) === 'sol' ? SOLANA_RENT_EXEMPT_LAMPORTS : 0n;

/**
 * The most of an asset a swap can sell when its fee is paid in that same asset. A fifth of the fee
 * is kept on top for the price to move, next to `minimumLeftover`, unless those alone take the rest
 * of the balance. `undefined` when the balance does not cover the fee.
 */
export const swapMaxAfterFee = (
    balance: bigint,
    fee: bigint,
    minimumLeftover = 0n
): bigint | undefined => {
    const reserve = (fee * 6n) / 5n + minimumLeftover;
    if (balance > reserve) return balance - reserve;
    return balance > fee ? balance - fee : undefined;
};

/** chain-kit's model of the prepared operation, bound to the route id it was prepared for. */
export const parseSwapOperation = (prepared: CrossSwapPrepared): Operation =>
    chainkit().Operation.Companion.parseWith(prepared.routeId, JSON.stringify(prepared.operation));

/**
 * Runs the operation through chain-kit's validation against what the user
 * confirmed: `account` spends at most the spend limit of its own asset, as
 * the native apps state a swap's intent. A refused finding blocks signing, and
 * so does an unlimited approval the user did not ask for.
 */
export const validateSwapOperation = async (
    mediator: Pick<ChainMediator, 'operation'>,
    operation: Operation,
    account: Account,
    swap: Pick<MultichainSwapConfirmation, 'spendLimit' | 'unlimitedApproval'>
): Promise<void> => {
    const kit = chainkit();
    const intent = new kit.Intent(
        [new kit.Intent.Spend(account.asset, swap.spendLimit)],
        null,
        kit.Intent.Source.Wallet
    );
    const finding = await mediator.operation.validate(operation, account, intent);
    if (!finding) return;
    // chain-kit only warns of a change that shares the account with other keys: a swap never
    // makes one, and the account could no longer act without them.
    if (finding.refused || finding.type === 'PermissionShared') {
        throw new SwapOperationRefusedError(finding.message, finding.type);
    }
    if (finding.type === 'Approval' && !swap.unlimitedApproval) {
        throw new SwapOperationRefusedError(
            'The prepared swap asks for an unlimited approval',
            finding.type
        );
    }
};

/**
 * The quote's minimum is only an estimate: the aggregator may reprice when
 * it builds the transaction, so the prepared figure is the binding one.
 */
export const swapMinimumReceiveAmount = (
    route: CrossSwapQuotedRoute,
    prepared: CrossSwapPrepared | undefined
): string => {
    const built = prepared?.humanSummary.minimumReceiveAmount;
    return built !== undefined && /^\d+$/.test(built) ? built : route.minimumDestinationAmount;
};

/** What a swap gives and takes, in base units: the quote the user tapped, or the route as prepared. */
export interface SwapTerms {
    /** The amount the swap is expected to deliver. */
    receive: bigint;
    /** The least the swap delivers. */
    minimum: bigint;
    /** The most of the source asset the swap takes. */
    spend: bigint;
}

/** The quote's minimum, scaled to what the route now receives. */
const minimumAt = (quotedMinimum: bigint, quoted: bigint, receives: bigint): bigint => {
    if (quoted <= 0n) return quotedMinimum;
    const scaled = quotedMinimum * receives;
    return receives < quoted ? (scaled + quoted - 1n) / quoted : scaled / quoted;
};

/**
 * The route as its prepared operation receives, as the native apps read it:
 * the aggregator may reprice between quote and build. A minimum the
 * operation does not state, and a value difference the quote states, move
 * with what the route now receives; the minimum is never above it.
 */
export const routeAsPrepared = (
    route: CrossSwapQuotedRoute,
    prepared: CrossSwapPrepared | undefined
): CrossSwapQuotedRoute => {
    const quoted = wireAmount(route.estimatedDestinationAmount);
    const quotedMinimum = wireAmount(route.minimumDestinationAmount);
    if (!prepared || quoted === undefined || quotedMinimum === undefined) return route;
    const summary = prepared.humanSummary;
    const receives = wireAmount(summary.receiveAmount) ?? quoted;
    const minimum =
        wireAmount(summary.minimumReceiveAmount) ?? minimumAt(quotedMinimum, quoted, receives);
    const bps = route.valueDifferenceBps;
    return {
        ...route,
        estimatedDestinationAmount: receives.toString(),
        minimumDestinationAmount: (minimum < receives ? minimum : receives).toString(),
        valueDifferenceBps:
            bps !== undefined && quoted > 0n
                ? Number(((BigInt(Math.round(bps)) + 10000n) * receives) / quoted) - 10000
                : bps
    };
};

export const swapTermsOf = (route: CrossSwapQuotedRoute): SwapTerms | undefined => {
    const receive = wireAmount(route.estimatedDestinationAmount);
    const minimum = wireAmount(route.minimumDestinationAmount);
    if (receive === undefined || minimum === undefined) return undefined;
    return {
        receive,
        minimum,
        spend: wireAmount(route.maximumSourceAmount ?? route.sourceAmount) ?? 0n
    };
};

/** A drop in what a swap delivers up to this much is drift, not a new price: the Android rule. */
export const SWAP_RECEIVE_DROP_TOLERANCE_BPS = 10n;

const dropsPastTolerance = (from: bigint, to: bigint): boolean =>
    (from - to) * 10000n > from * SWAP_RECEIVE_DROP_TOLERANCE_BPS;

export type SwapPriceChange = 'pay' | 'receive' | 'minimum';

/**
 * How the swap about to be signed is worse than the one the user tapped
 * Swap on, by the native apps' rule: it takes more of the source, it
 * delivers notably less, or its minimum fell by more than the delivered
 * amount did. A swap for an exact amount to receive asks about any drop.
 */
export const swapPriceChange = (
    tapped: SwapTerms,
    current: SwapTerms,
    exactOutput: boolean
): SwapPriceChange | undefined => {
    if (exactOutput && current.spend > tapped.spend) return 'pay';
    if (
        current.receive < tapped.receive &&
        (exactOutput ||
            current.receive < tapped.minimum ||
            dropsPastTolerance(tapped.receive, current.receive))
    ) {
        return 'receive';
    }
    if (dropsPastTolerance(tapped.minimum, current.minimum)) {
        if (tapped.receive <= 0n || current.minimum <= 0n) return 'minimum';
        if (current.minimum < (tapped.minimum * current.receive) / tapped.receive) return 'minimum';
    }
    return undefined;
};

/** The terms a user who accepted `change` agreed to: the minimum only when that was the change shown. */
export const acceptedSwapTerms = (
    tapped: SwapTerms,
    current: SwapTerms,
    change: SwapPriceChange
): SwapTerms => ({
    receive: current.receive,
    spend: current.spend,
    minimum:
        change === 'minimum'
            ? current.minimum
            : minimumAt(tapped.minimum, tapped.receive, current.receive)
});

/** Whether the prepared swap approves a token before it runs. */
export const swapHasApproval = (prepared: CrossSwapPrepared): boolean =>
    prepared.humanSummary.approvalAmount !== undefined ||
    prepared.humanSummary.approvalSpender !== undefined;

/** The `main` metas of a TON payload: the payload itself, or every call of a batch. */
const tonMainMetas = (payload: CrossSwapWirePayload): Record<string, unknown>[] => {
    if (payload.type === 'main') return [payload.meta];
    if (payload.type !== 'batch') {
        throw new Error(`Swap payload ${payload.id} is a ${payload.type}, not wallet messages`);
    }
    const calls = payload.meta.calls;
    if (!Array.isArray(calls) || calls.length === 0) {
        throw new Error(`Swap payload ${payload.id} is a batch with no calls`);
    }
    return calls.map((call, index) => {
        if (!isJsonObject(call) || call.type !== 'main' || !isJsonObject(call.meta)) {
            throw new Error(`Swap payload ${payload.id} has an unsupported call ${index}`);
        }
        return call.meta;
    });
};

const isTonPayload = (payload: CrossSwapWirePayload): boolean => payloadNetwork(payload) === 'ton';

/**
 * A TON route paid in a jetton the wallet transfers itself: its amount is
 * the jetton, not TON attached to a message, so only chain-kit builds it.
 */
export const isTonJettonDepositRoute = (prepared: CrossSwapPrepared): boolean =>
    prepared.operation.payloads.some(payload => {
        if (!isTonPayload(payload)) return false;
        try {
            return tonMainMetas(payload).some(meta => meta.token !== undefined);
        } catch {
            return false;
        }
    });

/**
 * A TON route sent as several wallet messages at once, as Omniston answers a
 * larger swap spread across pools. Every part has to go out in one wallet
 * transaction; sending only the first would swap an arbitrary share.
 */
export const isSplitTonSwapRoute = (prepared: CrossSwapPrepared): boolean => {
    const ton = prepared.operation.payloads.filter(isTonPayload);
    if (ton.length === 0) return false;
    try {
        return ton.reduce((count, payload) => count + tonMainMetas(payload).length, 0) > 1;
    } catch {
        return false;
    }
};

export interface TonSwapMessage {
    address: string;
    /** Nanotons attached to the message. */
    amount: string;
    /** The message body, a base64 BOC. */
    payload?: string;
}

/** Fields of a TON message the wallet-message senders cannot carry as they are. */
const TON_FIELDS_NOT_RELAYED = [
    'state_init',
    'mode',
    'bounce',
    'expire_at',
    'comment',
    'token',
    'format',
    'seqno'
];

/**
 * The wallet messages of a TON route, for the TON wallet senders and the
 * Battery relayer. A message with a field those senders would drop or
 * reinterpret is refused, as iOS refuses to relay one, rather than sent as
 * something else than the operation that was checked.
 */
export const tonSwapMessages = (prepared: CrossSwapPrepared): TonSwapMessage[] =>
    prepared.operation.payloads.flatMap(payload => {
        if (!isTonPayload(payload)) {
            throw new Error(`Swap payload ${payload.id} is not a TON payload`);
        }
        return tonMainMetas(payload).map(meta => {
            const field = TON_FIELDS_NOT_RELAYED.find(key => meta[key] !== undefined);
            if (field) {
                throw new Error(
                    `Swap payload ${payload.id} carries ${field}, which is not relayed`
                );
            }
            if (typeof meta.to !== 'string' || !meta.to) {
                throw new Error(`Swap payload ${payload.id} has no destination`);
            }
            const body = meta.body;
            if (body !== undefined && typeof body !== 'string') {
                throw new Error(`Swap payload ${payload.id} has a malformed body`);
            }
            return {
                address: meta.to,
                amount: requireWireAmount(meta.value, 'value', payload.id).toString(),
                payload: body || undefined
            };
        });
    });

export interface EvmSwapCallFields {
    to: string;
    /** Wei the call carries. */
    value: bigint;
    data: string;
}

/**
 * The EVM calls of a route in signing order, an approval first, for the
 * relayer that batches them. Only plain calls: the relayer signs no
 * authorization a payload might carry.
 */
export const evmSwapCallFields = (prepared: CrossSwapPrepared): EvmSwapCallFields[] =>
    prepared.operation.payloads.map(payload => {
        if (!isEvmSwapNetwork(payloadNetwork(payload)) || payload.type !== 'main') {
            throw new Error(`Swap payload ${payload.id} is not an EVM call`);
        }
        const { meta } = payload;
        if (meta.authorization !== undefined) {
            throw new Error(`Swap payload ${payload.id} carries an authorization`);
        }
        if (typeof meta.to !== 'string' || !meta.to) {
            throw new Error(`Swap payload ${payload.id} has no destination`);
        }
        const data = meta.data;
        if (data !== undefined && typeof data !== 'string') {
            throw new Error(`Swap payload ${payload.id} has malformed calldata`);
        }
        return {
            to: meta.to,
            value: requireWireAmount(meta.value, 'value', payload.id),
            data: data || '0x'
        };
    });

/**
 * Chain-coin base units the route moves out of the wallet on top of its
 * network fees, read off the payloads it broadcasts. It can exceed the
 * quoted source amount: a TON swap's message value carries the gas the DEX
 * contracts forward, and an EVM router call can ask for native value beyond
 * the traded amount, even when the source is a token. `undefined` when the
 * payloads don't say: a prebuilt transaction, a jetton or SPL transfer whose
 * `value` is the token, or a token source on a chain whose `value` is the
 * token amount.
 */
export const swapCoinSpend = (
    sourceAsset: CrossSwapAsset,
    prepared: CrossSwapPrepared | undefined
): bigint | undefined => {
    if (!prepared) return undefined;
    try {
        const network = swapNetworkOf(sourceAsset.chainId);
        const isCoin = sourceAsset.assetId.split('/')[2] === 'coin';
        if (!isCoin && network !== 'ton' && !isEvmSwapNetwork(network)) return undefined;
        const metas: Record<string, unknown>[] = [];
        for (const payload of prepared.operation.payloads) {
            if (network === 'ton') metas.push(...tonMainMetas(payload));
            else if (payload.type === 'main') metas.push(payload.meta);
            else return undefined;
        }
        if (metas.some(meta => meta.token !== undefined)) return undefined;
        return metas.reduce(
            (sum, meta) => sum + requireWireAmount(meta.value, 'value', prepared.routeId),
            0n
        );
    } catch {
        return undefined;
    }
};
