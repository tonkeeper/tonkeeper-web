import { Address } from '@ton/core';
import type { Asset, Chain, TokenType } from '@tonkeeper/chainkit';
import { chainkit } from '../../chains/chainkitLoader';

import type { CrossSwapAsset } from '../../swapsApi/SwapService';
import { normalizeCrossSwapAsset } from '../../swapsApi/SwapService';
import { CrossSwapAggregator, CrossSwapChainFamily } from '../../swapsApiGenerated';
import { ChainKitNetwork, chainKitToken, isSupportedChainKitNetwork } from './chainKitClient';

const TOKEN_TYPE: Record<string, () => TokenType> = {
    erc20: () => chainkit().TokenType.Erc20,
    'erc-20': () => chainkit().TokenType.Erc20,
    bep20: () => chainkit().TokenType.Bep20,
    trc20: () => chainkit().TokenType.Trc20,
    trc10: () => chainkit().TokenType.Trc10,
    jetton: () => chainkit().TokenType.Jetton,
    spl: () => chainkit().TokenType.Spl
};

export interface MultichainSwapWalletAddresses {
    ton: string;
    evm: string;
    btc: string;
    tron: string;
    /** Absent until the account gains its Solana wallet. */
    sol?: string;
}

/**
 * Every backend now mints `bsc` for the BNB Smart Chain; `bnb` is still
 * accepted on input so an id from an older payload maps onto chain-kit's code.
 */
const SWAP_NETWORK_ALIASES: Record<string, string> = { bnb: 'bsc' };

export const normalizeSwapNetwork = (network: string): string =>
    SWAP_NETWORK_ALIASES[network] ?? network;

export const swapNetworkOf = (chainId: string): ChainKitNetwork => {
    const network = normalizeSwapNetwork(chainId.split('/')[0]);
    if (!isSupportedChainKitNetwork(network)) {
        throw new Error(`Unsupported swap network: ${network}`);
    }
    return network;
};

const isCrossSwapAggregator = (value: string): value is CrossSwapAggregator =>
    (Object.values(CrossSwapAggregator) as string[]).includes(value);

const CHAIN_FAMILY: Record<string, CrossSwapChainFamily> = {
    ton: CrossSwapChainFamily.Ton,
    tron: CrossSwapChainFamily.Tron,
    btc: CrossSwapChainFamily.Utxo,
    sol: CrossSwapChainFamily.Solana
};

/**
 * A swap asset built from the multichain backend's own description of it —
 * a wallet asset row or trading asset details. The pickers list those rather
 * than the swaps catalog, so no pair restrictions come with the asset: a pair
 * no route serves surfaces as the quote's `pair_not_allowed`.
 */
export const crossSwapAssetOf = (
    asset: {
        assetId: string;
        symbol: string;
        name: string;
        decimals: number;
        image?: string;
    },
    swapAggregators: readonly string[] = []
): CrossSwapAsset => {
    const network = normalizeSwapNetwork(asset.assetId.split('/')[0]);
    return normalizeCrossSwapAsset({
        assetId: asset.assetId,
        symbol: asset.symbol,
        name: asset.name,
        decimals: asset.decimals,
        image: asset.image || undefined,
        chainFamily: CHAIN_FAMILY[network] ?? CrossSwapChainFamily.Evm,
        supportedAggregators: swapAggregators.filter(isCrossSwapAggregator)
    });
};

export const isChainKitSwapAsset = (asset: CrossSwapAsset): boolean => {
    const network = normalizeSwapNetwork(asset.chainId.split('/')[0]);
    return isSupportedChainKitNetwork(network);
};

/**
 * The wallets backend id for a swap asset, with a legacy `bnb/...` network
 * read as `bsc/...`. Use it to look up balances and prices of a
 * `CrossSwapAsset` in the multichain portfolio.
 */
export const swapAssetWalletId = (assetId: string): string => {
    const [network, ...rest] = assetId.split('/');
    return [normalizeSwapNetwork(network), ...rest].join('/');
};

/**
 * An asset id in the spelling every Tonkeeper backend mints and accepts:
 * `bsc/mainnet/bep20/0x55d3…` with a lowercase EVM address and
 * `ton/mainnet/jetton/0:…` with a raw TON address. Ids built on the client
 * can carry a checksummed or friendly address, which the swaps backend
 * answers with 404.
 */
export const canonicalAssetId = (assetId: string): string => {
    const [network = '', net = '', type = '', ...rest] = assetId.split('/');
    const chain = normalizeSwapNetwork(network);
    let address = rest.join('/');
    if (chain === 'ton' && address) {
        try {
            address = Address.parse(address).toRawString();
        } catch {
            // Not an address this client can parse — keep the producer's spelling.
        }
    } else if (address.startsWith('0x')) {
        address = address.toLowerCase();
    }
    return [chain, net, type, address].filter(Boolean).join('/');
};

const TOKEN_TYPE_SPELLINGS: ReadonlySet<string> = new Set([
    'token',
    'erc20',
    'erc-20',
    'bep20',
    'trc20',
    'trc10',
    'spl'
]);

/**
 * Whether two ids name the same asset. Comparison only — never sent to a
 * backend. The on-ramp and off-ramp endpoints echo Tron addresses lowercased,
 * and the token type is matched loosely so a payload summary spelled `token`
 * still matches the catalog's `erc20`.
 */
export const isSameAssetId = (a: string, b: string): boolean => {
    const key = (assetId: string) => {
        const [chain = '', net = '', type = '', ...rest] = canonicalAssetId(assetId).split('/');
        const kind = TOKEN_TYPE_SPELLINGS.has(type) ? 'token' : type;
        const address = chain === 'tron' ? rest.join('/').toLowerCase() : rest.join('/');
        return [chain, net, kind, address].filter(Boolean).join('/');
    };
    return key(a) === key(b);
};

const EVM_SWAP_NETWORKS: ReadonlySet<string> = new Set([
    'eth',
    'base',
    'bsc',
    'arb',
    'polygon',
    'avax',
    'robinhood'
]);

export const isEvmSwapNetwork = (network: string): boolean =>
    EVM_SWAP_NETWORKS.has(normalizeSwapNetwork(network));

export const swapWalletAddress = (
    chainId: string,
    addresses: MultichainSwapWalletAddresses
): string => {
    const network = swapNetworkOf(chainId);
    if (network === 'ton') return addresses.ton;
    if (network === 'btc') return addresses.btc;
    if (network === 'tron') return addresses.tron;
    if (network === 'sol') {
        if (!addresses.sol) throw new Error('The account has no Solana wallet');
        return addresses.sol;
    }
    return addresses.evm;
};

const normalizedTokenType = (network: ChainKitNetwork, type: string): string => {
    if (type !== 'token') return type;
    if (network === 'ton') return 'jetton';
    if (network === 'tron') return 'trc20';
    if (network === 'sol') return 'spl';
    return 'erc20';
};

export const buildSwapAsset = (asset: CrossSwapAsset, chain: Chain): Asset => {
    const [, , typeRaw = '', contract = ''] = asset.assetId.split('/');
    const network = swapNetworkOf(asset.chainId);
    if (typeRaw === 'coin') {
        return chainkit().Asset.Coin.Companion.of(chain);
    }
    if (!contract) throw new Error(`Swap asset ${asset.assetId} has no contract`);
    const type = normalizedTokenType(network, typeRaw);
    const tokenType = TOKEN_TYPE[type]?.();
    if (!tokenType) throw new Error(`Unsupported swap token type: ${type}`);
    return chainKitToken({
        id: asset.assetId,
        chain,
        symbol: asset.symbol,
        name: asset.name,
        decimals: asset.decimals,
        contract,
        tokenType
    });
};

export const sameSwapAddress = (chainId: string, a: string, b: string): boolean => {
    const network = normalizeSwapNetwork(chainId.split('/')[0]);
    if (network === 'ton') {
        try {
            return Address.parse(a).equals(Address.parse(b));
        } catch {
            return false;
        }
    }
    if (isEvmSwapNetwork(network)) return a.toLowerCase() === b.toLowerCase();
    return a === b;
};
