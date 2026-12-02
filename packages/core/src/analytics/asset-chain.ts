import { AssetChainSchema } from './generated/models/AssetChainSchema';

/**
 * Canonical chain dimension for analytics — the first segment of an Asset ID,
 * and the `asset_chain` field on the dapp events.
 */
export type AnalyticsAssetChain = AssetChainSchema;

/**
 * The app's own network codes (`ChainKitNetwork`, the multichain backend's
 * `Chain`, the dApp catalog's per-app chain) are the analytics vocabulary.
 */
const ANALYTICS_CHAINS: AnalyticsAssetChain[] = [
    'ton',
    'eth',
    'base',
    'arb',
    'bsc',
    'polygon',
    'avax',
    'robinhood',
    'sol',
    'tron',
    'btc',
    'ltc',
    'doge',
    'bch'
];

/**
 * Maps an app network code to the analytics chain vocabulary. Anything the
 * vocabulary doesn't name — a chain-agnostic entity, or a code from a backend
 * newer than this client — reports `multichain`, the value for an entity not
 * tied to a single chain.
 */
export const toAnalyticsAssetChain = (chain: string | undefined): AnalyticsAssetChain =>
    ANALYTICS_CHAINS.find(known => known === chain) ?? 'multichain';

/**
 * The chain of an entity connected on several at once (a WalletConnect session,
 * a dApp serving multiple chains): one chain reports itself, anything else is
 * `multichain`.
 */
export const toAnalyticsAssetChains = (chains: string[]): AnalyticsAssetChain =>
    chains.length === 1 ? toAnalyticsAssetChain(chains[0]) : 'multichain';
