import { Address } from '@ton/core';

import { BRAND_CONFIG } from '../../../config/brand';
import { seeIfValidTronAddress } from '../../../utils/common';
import { ChainKitNetwork, isSupportedChainKitNetwork } from '../../chainkit/chainKitClient';

/**
 * A funding asset as the backend spells it: `<chain>/mainnet/coin` for a
 * chain's own coin, `<chain>/mainnet/erc20/<address>` for a token, `bep20`
 * on bsc, `trc20/<base58>` on tron, `jetton/<raw address>` for USD₮ on ton.
 */
export interface PerpsFundingAssetId {
    readonly raw: string;
    readonly network: ChainKitNetwork;
    /** Unset for the chain's own coin. */
    readonly tokenAddress?: string;
}

/**
 * Where a deposit always lands: Lighter's gateway credits USDC on Ethereum,
 * so a quote naming anything else as its output is not a deposit.
 */
export const PERPS_USDC_ETHEREUM_ASSET_ID =
    'eth/mainnet/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const USDT_TON_MASTER = '0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';

/** The one jetton a deposit can be paid with. */
export const PERPS_USDT_TON_ASSET_ID = `ton/mainnet/jetton/${USDT_TON_MASTER}`;

/**
 * What a withdrawal can pay out in, in this order, as both native apps list
 * it: USDC on Ethereum first, then TON, the dollar stablecoins and the
 * chains' own coins. The wallet need not hold any of them: a payout only
 * needs the wallet's address on that chain.
 */
export const PERPS_WITHDRAW_DESTINATION_IDS: readonly string[] = [
    PERPS_USDC_ETHEREUM_ASSET_ID,
    'ton/mainnet/coin',
    'tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    'bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955',
    'eth/mainnet/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7',
    'arb/mainnet/erc20/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
    'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    'base/mainnet/erc20/0xfde4c96c8593536e31f229ea8f37b2ada2699bb2',
    'arb/mainnet/erc20/0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    'bsc/mainnet/bep20/0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
    'eth/mainnet/coin',
    'base/mainnet/coin',
    'arb/mainnet/coin',
    'bsc/mainnet/coin',
    'tron/mainnet/coin',
    'btc/mainnet/coin'
];

const EVM_NETWORKS: ReadonlySet<ChainKitNetwork> = new Set(['eth', 'base', 'bsc', 'arb']);

export const isEvmFundingNetwork = (network: ChainKitNetwork): boolean => EVM_NETWORKS.has(network);

const EVM_PAYLOAD_NETWORKS: ReadonlySet<ChainKitNetwork> = new Set([
    'eth',
    'base',
    'bsc',
    'arb',
    'polygon',
    'avax',
    'robinhood'
]);

/** Every network whose payload is an EVM transaction, tokens or not: its meta can carry an EIP-7702 authorization. */
export const isEvmPayloadNetwork = (network: ChainKitNetwork): boolean =>
    EVM_PAYLOAD_NETWORKS.has(network);

/** Native USDC, six decimals, on the chains Lighter's bridge takes it from: a deposit of it is 1:1 before fees. */
export const PERPS_USDC_SOURCE_ASSET_IDS: ReadonlySet<string> = new Set([
    PERPS_USDC_ETHEREUM_ASSET_ID,
    'arb/mainnet/erc20/0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    'base/mainnet/erc20/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    'polygon/mainnet/erc20/0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'
]);

/** Networks whose deposit payloads this client can check and sign; Solana's it cannot read. */
const isPayableNetwork = (network: ChainKitNetwork): boolean =>
    isEvmPayloadNetwork(network) || network === 'ton' || network === 'tron' || network === 'btc';

/** The coin a chain's network fee is paid in, as it is spelled for display. */
export const fundingCoinSymbol = (network: ChainKitNetwork): string => {
    switch (network) {
        case 'ton':
            return BRAND_CONFIG.coinSymbol;
        case 'bsc':
            return 'BNB';
        case 'tron':
            return 'TRX';
        case 'btc':
            return 'BTC';
        default:
            return 'ETH';
    }
};

export const fundingCoinDecimals = (network: ChainKitNetwork): number => {
    switch (network) {
        case 'ton':
            return 9;
        case 'tron':
            return 6;
        case 'btc':
            return 8;
        default:
            return 18;
    }
};

const isEthereumAddress = (value: string): boolean => /^0x[0-9a-f]{40}$/.test(value);

/** `<chain>/mainnet`, the form a payload names the chain to broadcast on. */
export const fundingChainId = (network: ChainKitNetwork): string => `${network}/mainnet`;

export const fundingNetworkOfChainId = (chainId: string): ChainKitNetwork | undefined => {
    const parts = chainId.toLowerCase().split('/');
    return parts.length === 2 && parts[1] === 'mainnet' && isSupportedChainKitNetwork(parts[0])
        ? parts[0]
        : undefined;
};

/** `undefined` for an asset this client cannot pay a deposit from. */
export const parsePerpsFundingAssetId = (raw: string): PerpsFundingAssetId | undefined => {
    const spelled = raw.split('/');
    const parts = spelled.map(part => part.toLowerCase());
    if (parts.length < 3) return undefined;
    const network = fundingNetworkOfChainId(`${parts[0]}/${parts[1]}`);
    if (!network || !isPayableNetwork(network)) return undefined;

    const kind = parts[2];
    if (kind === 'coin' && parts.length === 3) {
        return { raw, network };
    }
    if (parts.length !== 4) return undefined;
    if (kind === 'erc20' && isEvmFundingNetwork(network) && isEthereumAddress(parts[3])) {
        return { raw, network, tokenAddress: parts[3] };
    }
    if (kind === 'bep20' && network === 'bsc' && isEthereumAddress(parts[3])) {
        return { raw, network, tokenAddress: parts[3] };
    }
    // Base58 is case-sensitive, so a Tron token keeps the spelling it came with.
    if (kind === 'trc20' && network === 'tron' && seeIfValidTronAddress(spelled[3])) {
        return { raw, network, tokenAddress: spelled[3] };
    }
    if (kind === 'jetton' && network === 'ton' && parts[3] === USDT_TON_MASTER) {
        return { raw, network, tokenAddress: USDT_TON_MASTER };
    }
    return undefined;
};

const tonAddress = (value: string): Address | undefined => {
    try {
        return Address.parse(value);
    } catch {
        return undefined;
    }
};

/**
 * Ethereum spells one address in several cases and TON in several encodings,
 * so those are compared by what they name. Tron and Bitcoin addresses are
 * compared as written.
 */
export const sameFundingAddress = (a: string, b: string): boolean => {
    if (isEthereumAddress(a.toLowerCase()) && isEthereumAddress(b.toLowerCase())) {
        return a.toLowerCase() === b.toLowerCase();
    }
    const tonA = tonAddress(a);
    const tonB = tonA && tonAddress(b);
    if (tonA && tonB) return tonA.equals(tonB);
    return a === b;
};
