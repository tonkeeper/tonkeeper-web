import type { GaslessV2Config } from '../../batteryApi';
import { EVM_GASLESS_PAYLOAD_TYPE } from './evmGaslessCall';

const PREBUILD_PAYLOAD_TYPE = 'prebuild';

export interface EvmRelayedChain {
    chainId: string;
    /** Relayer ids of the assets that can pay the fee. */
    assetIds: string[];
}

/** The chains whose transfers the relayer carries as a `main` payload. */
export const relayedChainsOf = (config: GaslessV2Config): EvmRelayedChain[] =>
    config.chains
        .filter(chain => chain.payloadTypes.includes(EVM_GASLESS_PAYLOAD_TYPE))
        .map(chain => ({ chainId: chain.chainId, assetIds: chain.assets.map(a => a.id) }));

/** The chains whose swaps the relayer carries as transactions it builds: TRON and Solana. */
export const prebuildRelayedChainsOf = (config: GaslessV2Config): EvmRelayedChain[] =>
    config.chains
        .filter(
            chain =>
                chain.payloadTypes.includes(PREBUILD_PAYLOAD_TYPE) ||
                chain.payloadTypes.includes(EVM_GASLESS_PAYLOAD_TYPE)
        )
        .map(chain => ({ chainId: chain.chainId, assetIds: chain.assets.map(a => a.id) }));

/**
 * The relayer config kept for `lifetime`. A config that cannot be read leaves the last one in
 * force; with none read yet the answer is `undefined`, and no chain is relayed.
 */
export class EvmGaslessRelayedChains {
    private cached?: { chains: EvmRelayedChain[]; loadedAt: number };

    private loading?: Promise<EvmRelayedChain[] | undefined>;

    constructor(
        private readonly loadConfig: () => Promise<GaslessV2Config>,
        private readonly lifetimeMs = 15 * 60_000,
        private readonly now: () => number = Date.now,
        private readonly toChains: (config: GaslessV2Config) => EvmRelayedChain[] = relayedChainsOf
    ) {}

    async chains(): Promise<EvmRelayedChain[] | undefined> {
        if (this.cached && this.now() - this.cached.loadedAt < this.lifetimeMs) {
            return this.cached.chains;
        }
        if (!this.loading) {
            this.loading = this.loadConfig()
                .then(this.toChains)
                .catch(() => undefined)
                .finally(() => {
                    this.loading = undefined;
                });
        }
        const loaded = await this.loading;
        if (loaded) {
            this.cached = { chains: loaded, loadedAt: this.now() };
            return loaded;
        }
        return this.cached?.chains;
    }

    async isRelayed(chainId: string): Promise<boolean> {
        return !!(await this.chains())?.some(chain => chain.chainId === chainId);
    }
}
