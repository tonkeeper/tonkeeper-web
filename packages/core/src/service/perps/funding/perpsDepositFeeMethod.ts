import { TRON_USDT_ASSET } from '../../../entries/crypto/asset/constants';
import type { EvmGaslessCall } from '../../evm-gasless/evmGaslessCall';
import { canPay, EvmFeeKey, EvmFeeMethod, evmFeeKey } from '../../evm-gasless/evmGaslessFees';
import { readDepositBatch } from './perpsDepositCalldata';
import type { PerpsDepositQuote } from './perpsDepositQuote';
import { tronAddressFromEvmHex } from '../../tron-blockchain/tron-transaction';
import { fundingChainId, isEvmPayloadNetwork } from './perpsFundingAssetId';

/**
 * The calls of a deposit as the relayer takes them, in the order they run.
 * Only a payment from an EVM chain that the wallet signs plainly can be
 * relayed: a delegated payment, a prebuilt transaction and a direct gateway
 * deposit (recorded by the hash of the wallet's own transaction) are signed
 * and sent by the wallet itself. Payments from TON, TRON and Bitcoin never go
 * through this relayer; Battery pays those through {@link perpsDepositBatteryRoute}.
 */
export const perpsDepositRelayCalls = (quote: PerpsDepositQuote): EvmGaslessCall[] | undefined => {
    const { network } = quote.sourceAsset;
    if (!isEvmPayloadNetwork(network) || quote.route === 'directGateway') return undefined;
    const chainId = fundingChainId(network);
    const calls: EvmGaslessCall[] = [];
    try {
        for (const payload of quote.payloads) {
            if (payload.delegation || payload.kind === 'prebuilt') return undefined;
            const items = payload.kind === 'batch' ? readDepositBatch(payload) : [payload];
            for (const item of items) {
                calls.push({
                    kind: 'swap',
                    chainId,
                    sender: quote.sender,
                    to: item.to,
                    value: item.valueUnits ?? 0n,
                    data: item.data ?? '0x'
                });
            }
        }
    } catch {
        return undefined;
    }
    return calls.length > 0 ? calls : undefined;
};

/** A TON message of a deposit, as the wallet-message payload the legacy senders take. */
export interface PerpsTonBatteryMessage {
    address: string;
    /** Nanotons. */
    amount: string;
    /** A base64 BOC. */
    payload?: string;
}

/**
 * A deposit Battery pays through the legacy senders of the wallet: a jetton
 * from TON, sent as the messages of the quote, or USD₮ from TRON, sent as the
 * plain transfer the quote asks for.
 */
export type PerpsDepositBatteryRoute =
    | { kind: 'ton'; messages: PerpsTonBatteryMessage[] }
    | { kind: 'tron'; recipient: string; amountUnits: bigint };

export type PerpsDepositRelayRoute =
    | { kind: 'evm'; calls: EvmGaslessCall[] }
    | PerpsDepositBatteryRoute;

/** The send failed on the Battery path; `mayHaveBroadcast` is set when the payment may be out. */
export class PerpsBatteryRelayError extends Error {
    override name = 'PerpsBatteryRelayError';

    constructor(readonly failure: unknown, readonly mayHaveBroadcast: boolean) {
        super(failure instanceof Error ? failure.message : 'battery relay failed');
        Object.setPrototypeOf(this, PerpsBatteryRelayError.prototype);
    }
}

const TRC20_TRANSFER_DATA = /^0xa9059cbb0{24}([0-9a-f]{40})([0-9a-f]{64})$/i;

/**
 * The Battery route of a deposit, when the quote has one. Battery pays no
 * delegated, prebuilt or batched payment, and no coin deposit: TON takes a
 * jetton sent in plain messages, TRON takes USD₮ sent by one `transfer` of
 * exactly the quoted amount.
 */
export const perpsDepositBatteryRoute = (
    quote: PerpsDepositQuote
): PerpsDepositBatteryRoute | undefined => {
    const { network, tokenAddress } = quote.sourceAsset;
    if (tokenAddress === undefined || quote.payloads.length === 0) return undefined;
    if (network === 'ton') {
        const messages: PerpsTonBatteryMessage[] = [];
        for (const payload of quote.payloads) {
            if (payload.kind !== 'main' || payload.delegation) return undefined;
            if (!payload.to || payload.valueUnits === undefined) return undefined;
            messages.push({
                address: payload.to,
                amount: payload.valueUnits.toString(),
                payload: payload.data || undefined
            });
        }
        return { kind: 'ton', messages };
    }
    if (network === 'tron' && tokenAddress === TRON_USDT_ASSET.address) {
        const [payload] = quote.payloads;
        if (quote.payloads.length !== 1 || payload.kind !== 'main' || payload.delegation) {
            return undefined;
        }
        if (payload.to !== tokenAddress || (payload.valueUnits ?? 0n) !== 0n) return undefined;
        const decoded = TRC20_TRANSFER_DATA.exec(payload.data ?? '');
        if (!decoded) return undefined;
        const amountUnits = BigInt(`0x${decoded[2]}`);
        if (amountUnits !== quote.sourceAmountUnits) return undefined;
        try {
            return {
                kind: 'tron',
                recipient: tronAddressFromEvmHex(`0x${decoded[1]}`),
                amountUnits
            };
        } catch {
            return undefined;
        }
    }
    return undefined;
};

/**
 * The method a deposit opens with: the saved one while it can pay, else the
 * first that can. When none can, the saved one stays (Battery keeps its
 * top-up), else the first listed.
 */
export const resolvePerpsFeeKey = (
    saved: string | undefined,
    methods: readonly EvmFeeMethod[]
): EvmFeeKey | undefined => {
    const keyed = methods.map(method => ({ method, key: evmFeeKey(method) }));
    const kept = keyed.find(item => item.key === saved);
    if (kept && canPay(kept.method)) return kept.key;
    const payable = keyed.find(item => canPay(item.method));
    if (payable) return payable.key;
    return (kept ?? keyed[0])?.key;
};

export interface PerpsDepositFeeOffers {
    batteryOffered: boolean;
    /** Set only while Battery is offered. */
    batterySufficient?: boolean;
    gaslessOffered: boolean;
}

/** Which ways around the chain coin the picker lists, as the analytics name them. */
export const perpsDepositFeeOffers = (methods: readonly EvmFeeMethod[]): PerpsDepositFeeOffers => {
    const battery = methods.find(method => method.kind === 'battery');
    return {
        batteryOffered: battery !== undefined,
        batterySufficient: battery ? !battery.insufficient : undefined,
        gaslessOffered: methods.some(method => method.kind === 'token')
    };
};

/**
 * What MAX fills in when a relayed method pays the fee: the whole balance,
 * less the fee when it is paid in the token being sent. A balance the fee
 * takes whole stays whole: the form then says it is short.
 */
export const perpsRelayedMaxUnits = (args: {
    balanceUnits: bigint;
    method: Pick<EvmFeeMethod, 'kind' | 'fee'>;
    /** The method's fee token is the asset being sent. */
    paysInSentToken: boolean;
}): bigint => {
    if (args.method.kind !== 'token' || !args.paysInSentToken) return args.balanceUnits;
    return args.balanceUnits > args.method.fee
        ? args.balanceUnits - args.method.fee
        : args.balanceUnits;
};
