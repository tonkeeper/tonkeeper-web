/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { CrossSwapWirePayload } from '../../../swapsApi/SwapService';
import type { MultichainSwapExecutionInput } from '../../chainkit/multichainSwapExecution';
import { evmSwapCalls } from '../evmGaslessSwap';

const checkSwapBeforeSigning = vi.hoisted(() => vi.fn());

vi.mock('../../chainkit/multichainSwapExecution', () => ({ checkSwapBeforeSigning }));

const SENDER = '0x9858effd232b4033e47d90003d41ec34ecaeda94';
const ROUTER = '0xF90Fcfc48e36d1214B1854Ce91EE1E5D06Eb6e9B';
const USDT_BSC = 'bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955';

const evmMain = (meta: Record<string, unknown>, id = 'p1'): CrossSwapWirePayload => ({
    id,
    type: 'main',
    chain_id: 'bsc/mainnet',
    version: 1,
    meta
});

const swap = (sourceAssetId: string, payloads: CrossSwapWirePayload[]) =>
    ({
        sourceAsset: {
            assetId: sourceAssetId,
            chainId: sourceAssetId.split('/').slice(0, 2).join('/')
        },
        destinationAsset: { assetId: 'ton/mainnet/coin', chainId: 'ton/mainnet' },
        sourceAddress: SENDER,
        spendLimit: 10n ** 18n,
        prepared: { routeId: 'route', operation: { id: 'route', payloads } }
    } as unknown as MultichainSwapExecutionInput);

describe('evmSwapCalls', () => {
    it('carries an approval and the swap as calls of the sender, after the checks pass', async () => {
        checkSwapBeforeSigning.mockResolvedValueOnce(undefined);
        const input = swap(USDT_BSC, [
            evmMain({ to: USDT_BSC.split('/')[3], value: '0', data: '0x095ea7b3' }, 'approve'),
            evmMain({ to: ROUTER, value: '5', data: '0xabcdef' }, 'swap')
        ]);
        const result = await evmSwapCalls(input);
        expect(checkSwapBeforeSigning).toHaveBeenCalledWith(input);
        expect(result?.calls).toHaveLength(2);
        expect(result?.main).toMatchObject({
            kind: 'swap',
            chainId: 'bsc/mainnet',
            sender: SENDER,
            to: ROUTER,
            value: 5n,
            data: '0xabcdef'
        });
    });

    it('rejects a route that fails the checks', async () => {
        checkSwapBeforeSigning.mockRejectedValueOnce(new Error('refused'));
        await expect(
            evmSwapCalls(swap(USDT_BSC, [evmMain({ to: ROUTER, value: '0', data: '0x' })]))
        ).rejects.toThrow('refused');
    });

    it('leaves a call with an authorization to chain-kit', async () => {
        await expect(
            evmSwapCalls(
                swap(USDT_BSC, [evmMain({ to: ROUTER, value: '0', data: '0x', authorization: {} })])
            )
        ).resolves.toBeUndefined();
    });

    it('leaves a call to something other than an address to chain-kit', async () => {
        await expect(
            evmSwapCalls(swap(USDT_BSC, [evmMain({ to: 'not-an-address', value: '0' })]))
        ).resolves.toBeUndefined();
    });

    it('leaves a route off the EVM chains to chain-kit', async () => {
        await expect(
            evmSwapCalls(
                swap('ton/mainnet/coin', [
                    { ...evmMain({ to: ROUTER, value: '1' }), chain_id: 'ton/mainnet' }
                ])
            )
        ).resolves.toBeUndefined();
    });
});
