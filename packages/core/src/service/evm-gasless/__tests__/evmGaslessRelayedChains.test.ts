/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { EvmGaslessRelayedChains, relayedChainsOf } from '../evmGaslessRelayedChains';

const config = {
    chains: [
        { chainId: 'eth/mainnet', payloadTypes: ['main'], assets: [{ id: 'battery/mainnet' }] },
        { chainId: 'ton/mainnet', payloadTypes: ['ton'], assets: [] }
    ]
} as never;

describe('relayed chains', () => {
    it('lists the chains that carry a main payload', () => {
        expect(relayedChainsOf(config)).toEqual([
            { chainId: 'eth/mainnet', assetIds: ['battery/mainnet'] }
        ]);
    });

    it('keeps the config for its lifetime', async () => {
        let now = 0;
        const load = vi.fn().mockResolvedValue(config);
        const chains = new EvmGaslessRelayedChains(load, 1000, () => now);
        expect(await chains.isRelayed('eth/mainnet')).toBe(true);
        expect(await chains.isRelayed('bsc/mainnet')).toBe(false);
        expect(load).toHaveBeenCalledTimes(1);
        now = 1001;
        await chains.chains();
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('keeps the last config when a reload fails', async () => {
        let now = 0;
        const load = vi.fn().mockResolvedValueOnce(config).mockRejectedValue(new Error('down'));
        const chains = new EvmGaslessRelayedChains(load, 1000, () => now);
        await chains.chains();
        now = 5000;
        expect(await chains.isRelayed('eth/mainnet')).toBe(true);
    });

    it('relays no chain while the config was never read', async () => {
        const chains = new EvmGaslessRelayedChains(() => Promise.reject(new Error('down')));
        expect(await chains.isRelayed('eth/mainnet')).toBe(false);
        expect(await chains.chains()).toBeUndefined();
    });
});
