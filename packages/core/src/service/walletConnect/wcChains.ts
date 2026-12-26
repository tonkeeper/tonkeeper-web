import { decodeBitcoinAddress, BITCOIN_MAINNET } from './wcBitcoinRequest';
import { AccountMultichain } from '../../entries/account';
import { orderMultichainChains } from '../../chains/multichain-chain-order';
import { ChainKitNetwork } from '../chainkit/chainKitClient';
import {
    WC_EVM_EVENTS,
    WC_EVM_METHODS,
    WC_SOLANA_EVENTS,
    WC_SOLANA_METHODS,
    WC_TRON_METHODS
} from './wcConstants';

/**
 * Networks reachable over WalletConnect. TON dApps connect via TonConnect
 * instead, and BTC has no dApp ecosystem — matching the native apps'
 * WalletConnect chain set exactly.
 */
export type WalletConnectNetwork = Exclude<ChainKitNetwork, 'ton'>;

const CAIP_CHAIN: Record<WalletConnectNetwork, string> = {
    btc: BITCOIN_MAINNET,
    eth: 'eip155:1',
    base: 'eip155:8453',
    arb: 'eip155:42161',
    bsc: 'eip155:56',
    polygon: 'eip155:137',
    avax: 'eip155:43114',
    robinhood: 'eip155:4663',
    tron: 'tron:0x2b6653dc',
    sol: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'
};

/**
 * Identifiers dApps still request a network under besides the advertised
 * one: older Solana adapters name mainnet by its pre-1.0 genesis hash.
 * Matched case-sensitively — Solana references are base58.
 */
const LEGACY_CAIP_CHAINS: Partial<Record<WalletConnectNetwork, string[]>> = {
    sol: ['solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ']
};

export const WALLET_CONNECT_NETWORKS = orderMultichainChains(
    Object.keys(CAIP_CHAIN) as WalletConnectNetwork[]
);

export const caipChainOf = (network: WalletConnectNetwork): string => CAIP_CHAIN[network];

/** Every CAIP-2 identifier the network answers to, the advertised one first. */
export const caipChainsOf = (network: WalletConnectNetwork): string[] => [
    CAIP_CHAIN[network],
    ...(LEGACY_CAIP_CHAINS[network] ?? [])
];

export const networkOfCaipChain = (caipChain: string): WalletConnectNetwork | undefined =>
    WALLET_CONNECT_NETWORKS.find(network => caipChainsOf(network).includes(caipChain));

/** Decimal EIP-155 chain id (`1`, `56`, …) as ERC-681 links carry it. */
export const networkOfEip155ChainId = (chainId: number): WalletConnectNetwork | undefined =>
    networkOfCaipChain(`eip155:${chainId}`);

export const WALLET_CONNECT_EVM_NETWORKS = WALLET_CONNECT_NETWORKS.filter(network =>
    CAIP_CHAIN[network].startsWith('eip155:')
);

/** Hex-encoded EIP-155 chain id (`0x1`) as seen by the injected EVM provider. */
export const evmHexChainIdOf = (network: WalletConnectNetwork): string =>
    `0x${Number(CAIP_CHAIN[network].split(':')[1]).toString(16)}`;

export const networkOfEvmHexChainId = (chainId: string): WalletConnectNetwork | undefined =>
    WALLET_CONNECT_EVM_NETWORKS.find(network => evmHexChainIdOf(network) === chainId.toLowerCase());

export interface WalletConnectNamespace {
    chains: string[];
    methods: string[];
    events: string[];
    accounts: string[];
}

/**
 * The `supportedNamespaces` record for `buildApprovedNamespaces`,
 * offering every WalletConnect-capable chain the account has a wallet
 * for. One EVM wallet entry serves all eip155 chains — the address is
 * identical across them.
 */
export const buildSupportedNamespaces = (
    account: AccountMultichain
): Record<string, WalletConnectNamespace> => {
    const namespaces: Record<string, WalletConnectNamespace> = {};

    const evmWallet = account.getWalletByChain('evm');
    if (evmWallet && 'rawAddress' in evmWallet) {
        const chains = WALLET_CONNECT_EVM_NETWORKS.map(caipChainOf);
        namespaces.eip155 = {
            chains,
            methods: [...WC_EVM_METHODS],
            events: [...WC_EVM_EVENTS],
            accounts: chains.map(chain => `${chain}:${evmWallet.rawAddress}`)
        };
    }

    const tronWallet = account.getWalletByChain('tron');
    if (tronWallet && 'rawAddress' in tronWallet) {
        const chain = caipChainOf('tron');
        namespaces.tron = {
            chains: [chain],
            methods: [...WC_TRON_METHODS],
            events: [],
            accounts: [`${chain}:${tronWallet.rawAddress}`]
        };
    }

    const solWallet = account.getWalletByChain('sol');
    if (solWallet && 'rawAddress' in solWallet) {
        const chains = caipChainsOf('sol');
        namespaces.solana = {
            chains,
            methods: [...WC_SOLANA_METHODS],
            events: [...WC_SOLANA_EVENTS],
            accounts: chains.map(chain => `${chain}:${solWallet.rawAddress}`)
        };
    }

    const btcWallet = account.getWalletByChain('btc');
    if (btcWallet && 'chain' in btcWallet && btcWallet.chain === 'btc'
        && btcWallet.derivationPath === "m/84'/0'/0'/0/0") {
        try {
            decodeBitcoinAddress(btcWallet.rawAddress);
            namespaces.bip122 = {
                chains: [BITCOIN_MAINNET],
                methods: ['signMessage'],
                events: [],
                accounts: [`${BITCOIN_MAINNET}:${btcWallet.rawAddress}`]
            };
        } catch {
            // Unsupported Bitcoin address: do not advertise signing.
        }
    }

    return namespaces;
};

export interface ProposalNamespacesLike {
    [namespace: string]: { chains?: string[] };
}

/**
 * Network codes a proposal would grant if approved: the dApp's
 * required+optional chains intersected with the chains the account has
 * wallets for, in `WALLET_CONNECT_NETWORKS` order. An empty result means
 * the proposal cannot be approved (`buildApprovedNamespaces` would throw
 * on the unsupported required namespaces).
 */
export const proposalNetworks = (
    proposalParams: {
        requiredNamespaces: ProposalNamespacesLike;
        optionalNamespaces?: ProposalNamespacesLike;
    },
    account: AccountMultichain
): WalletConnectNetwork[] => {
    const requested = new Set(
        [
            ...Object.entries(proposalParams.requiredNamespaces),
            ...Object.entries(proposalParams.optionalNamespaces ?? {})
        ].flatMap(([key, namespace]) => (key.includes(':') ? [key] : namespace.chains ?? []))
    );
    const supported = buildSupportedNamespaces(account);
    const offered = new Set(Object.values(supported).flatMap(namespace => namespace.chains ?? []));
    return WALLET_CONNECT_NETWORKS.filter(network =>
        caipChainsOf(network).some(chain => requested.has(chain) && offered.has(chain))
    );
};

/**
 * Network codes a session ended up granting, in `WALLET_CONNECT_NETWORKS`
 * order, derived from the approved namespaces' `accounts` entries.
 */
export const sessionNetworks = (namespaces: {
    [namespace: string]: { accounts: string[] };
}): WalletConnectNetwork[] => {
    const granted = new Set<WalletConnectNetwork>();
    for (const namespace of Object.values(namespaces)) {
        for (const account of namespace.accounts) {
            const caipChain = account.split(':').slice(0, 2).join(':');
            const network = networkOfCaipChain(caipChain);
            if (network) {
                granted.add(network);
            }
        }
    }
    return WALLET_CONNECT_NETWORKS.filter(network => granted.has(network));
};

/**
 * Addresses a session granted on `network`, under any of the network's
 * CAIP-2 identifiers, without duplicates.
 */
export const sessionAddressesOn = (
    namespaces: { [namespace: string]: { accounts: string[] } },
    network: WalletConnectNetwork
): string[] => {
    const identifiers = caipChainsOf(network);
    const addresses = Object.values(namespaces).flatMap(namespace =>
        namespace.accounts.flatMap(account => {
            const parts = account.split(':');
            return identifiers.includes(parts.slice(0, 2).join(':'))
                ? [parts.slice(2).join(':')]
                : [];
        })
    );
    return [...new Set(addresses)];
};
