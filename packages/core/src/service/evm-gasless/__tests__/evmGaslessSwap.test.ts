/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { CrossSwapPayloadKind, CrossSwapPayloadType } from '../../../swapsApiGenerated';
import type { MultichainSwapConfirmation } from '../../chainkit/multichainSwapService';
import { evmSwapCalls } from '../evmGaslessSwap';

vi.mock('../../../chains/chainkitLoader', () => ({
    loadChainkit: vi.fn(() => {
        throw new Error('chain-kit must not load for a route the relayer cannot carry');
    }),
    chainkit: vi.fn()
}));

const SENDER = '0x9858effd232b4033e47d90003d41ec34ecaeda94';
const USDT_BSC = 'bsc/mainnet/bep20/0x55d398326f99059ff775485246999027b3197955';

const swap = (sourceAssetId: string, payloadType: CrossSwapPayloadType) =>
    ({
        sourceAsset: {
            assetId: sourceAssetId,
            chainId: sourceAssetId.split('/').slice(0, 2).join('/')
        },
        destinationAsset: { assetId: 'ton/mainnet/coin', chainId: 'ton/mainnet' },
        prepared: {
            aggregator: 'swapsxyz',
            payloads: [
                {
                    payloadId: 'p1',
                    kind: CrossSwapPayloadKind.Main,
                    chainId: 'bsc/mainnet',
                    payloadType,
                    payload:
                        '{"amount":"1000000000000000000","to":"0xF90Fcfc48e36d1214B1854Ce91EE1E5D06Eb6e9B"}'
                }
            ]
        }
    } as unknown as MultichainSwapConfirmation);

describe('evmSwapCalls', () => {
    it('leaves a token deposit route to the coin fee', async () => {
        await expect(
            evmSwapCalls(swap(USDT_BSC, CrossSwapPayloadType.AltVmDeposit), SENDER)
        ).resolves.toBeUndefined();
    });

    it('leaves an EVM leg with no calldata from a token to the coin fee: it is a deposit', async () => {
        await expect(
            evmSwapCalls(swap(USDT_BSC, CrossSwapPayloadType.EvmTx), SENDER)
        ).resolves.toBeUndefined();
    });

    it('leaves a swaps.xyz leg from a token to the coin fee, calldata or not', async () => {
        const withCalldata = swap(USDT_BSC, CrossSwapPayloadType.EvmTx);
        const main = (withCalldata.prepared.payloads as unknown as { payload: string }[])[0];
        main.payload = JSON.stringify({
            to: '0x55d398326f99059ff775485246999027b3197955',
            value: '0',
            data: '0xa9059cbb000000000000000000000000f90fcfc48e36d1214b1854ce91ee1e5d06eb6e9b00000000000000000000000000000000000000000000000014d1120d7b160000'
        });
        await expect(evmSwapCalls(withCalldata, SENDER)).resolves.toBeUndefined();
    });

    it('leaves a route off the EVM chains to the coin fee', async () => {
        await expect(
            evmSwapCalls(
                swap('ton/mainnet/jetton/0:abc', CrossSwapPayloadType.AltVmDeposit),
                SENDER
            )
        ).resolves.toBeUndefined();
    });
});
