import type { GaslessV2Payload } from '../../batteryApi';

/** The operation type a call serves, echoed back by the relayer in `operation.type`. */
export type EvmGaslessCallKind = 'transfer' | 'swap';

/** One call of the sender's, as `/gasless/estimate` and `/gasless/emulate` take it. */
export interface EvmGaslessCall {
    kind: EvmGaslessCallKind;
    /** The relayer's spelling of the chain, `eth/mainnet`. */
    chainId: string;
    sender: string;
    to: string;
    /** Coin value in wei, decimal. */
    value: bigint;
    /** Calldata as hex; `0x` for a plain coin transfer. */
    data: string;
}

export const EVM_GASLESS_PAYLOAD_TYPE = 'main';
export const EVM_GASLESS_PAYLOAD_VERSION = 1;

const TRANSFER_SELECTOR = 'a9059cbb';
export const FEE_TRANSFER_SELECTOR = TRANSFER_SELECTOR;
const WORD_HEX_LENGTH = 64;
const ADDRESS_HEX_LENGTH = 40;
const FEE_TOKEN_TYPES: ReadonlySet<string> = new Set(['erc20', 'bep20']);

const hexAddress = (value: string): string | undefined => {
    const address = value.toLowerCase().replace(/^0x/, '');
    return address.length === ADDRESS_HEX_LENGTH && /^[0-9a-f]+$/.test(address)
        ? address
        : undefined;
};

export const isEvmAddress = (value: string): boolean => hexAddress(value) !== undefined;

const word = (hex: string) => hex.padStart(WORD_HEX_LENGTH, '0');

/** `transfer(address,uint256)` calldata: the selector, then both arguments as 32-byte words. */
export const erc20TransferData = (recipient: string, amount: bigint): string | undefined => {
    const address = hexAddress(recipient);
    if (!address || amount < 0n) return undefined;
    const value = amount.toString(16);
    if (value.length > WORD_HEX_LENGTH) return undefined;
    return `0x${TRANSFER_SELECTOR}${word(address)}${word(value)}`;
};

/** The relayer's chain id of an EVM asset id: its first two segments, `bsc/mainnet`. */
export const relayerChainIdOfAsset = (assetId: string): string | undefined => {
    const [network, net] = assetId.split('/');
    return network && net ? `${network}/${net}` : undefined;
};

/**
 * The call that moves `amount` of `assetId` from `sender` to `recipient`: the coin's own value
 * transfer, or an ERC-20 / BEP-20 `transfer` on the token's contract. `undefined` for what the
 * relayer cannot carry: another token standard, or a recipient that is not a 20-byte hex address.
 */
export const buildEvmTransferCall = (args: {
    sender: string;
    assetId: string;
    recipient: string;
    amount: bigint;
}): EvmGaslessCall | undefined => {
    const chainId = relayerChainIdOfAsset(args.assetId);
    const [, , type = '', contract = ''] = args.assetId.split('/');
    if (!chainId || !isEvmAddress(args.recipient)) return undefined;
    if (type === 'coin') {
        return {
            kind: 'transfer',
            chainId,
            sender: args.sender,
            to: args.recipient,
            value: args.amount,
            data: '0x'
        };
    }
    if (!FEE_TOKEN_TYPES.has(type.toLowerCase()) || !isEvmAddress(contract)) return undefined;
    const data = erc20TransferData(args.recipient, args.amount);
    if (!data) return undefined;
    return { kind: 'transfer', chainId, sender: args.sender, to: contract, value: 0n, data };
};

/** A swap route's call, as the route built it: `value` is the coin sent along with it. */
export const buildEvmSwapCall = (args: {
    sender: string;
    chainId: string;
    to: string;
    value: bigint;
    data: string;
}): EvmGaslessCall | undefined => {
    if (!isEvmAddress(args.to) || !/^0x([0-9a-fA-F]{2})*$/.test(args.data)) return undefined;
    return { kind: 'swap', ...args };
};

/** The unsigned payload the relayer prices and emulates; `id` tells the calls of a batch apart. */
export const evmGaslessPayload = (call: EvmGaslessCall, id = 'p_01'): GaslessV2Payload => ({
    id,
    type: EVM_GASLESS_PAYLOAD_TYPE,
    chainId: call.chainId,
    version: EVM_GASLESS_PAYLOAD_VERSION,
    meta: { to: call.to, value: call.value.toString(), data: call.data }
});
