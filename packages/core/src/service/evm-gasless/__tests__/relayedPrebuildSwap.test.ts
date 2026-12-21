/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { MultichainSwapExecutionInput } from '../../chainkit/multichainSwapExecution';
import { EvmGaslessError } from '../evmGaslessRelayer';
import { prebuildSwapRequest, sendPrebuildSwap } from '../relayedPrebuildSwap';

const order: string[] = [];
const checkSwapBeforeSigning = vi.hoisted(() => vi.fn());
const openSwapChain = vi.hoisted(() => vi.fn());

vi.mock('../../chainkit/multichainSwapExecution', () => ({
    checkSwapBeforeSigning,
    openSwapChain,
    ownerAccount: vi.fn(),
    signerAccount: vi.fn()
}));

const swap = (
    assetId: string,
    payloadType: string,
    chainId = assetId.split('/').slice(0, 2).join('/')
) =>
    ({
        sourceAsset: { assetId, chainId },
        sourceAddress: 'sender',
        spendLimit: 10n,
        prepared: {
            routeId: 'route',
            operation: {
                id: 'route',
                payloads: [
                    {
                        id: 'p1',
                        type: payloadType,
                        chain_id: chainId,
                        version: 1,
                        meta: { data: 'x' }
                    }
                ]
            }
        }
    } as unknown as MultichainSwapExecutionInput);

describe('prebuildSwapRequest', () => {
    it('carries the route payloads once the checks pass', async () => {
        checkSwapBeforeSigning.mockResolvedValueOnce(undefined);
        const request = await prebuildSwapRequest(swap('tron/mainnet/trc20/T', 'prebuild'));
        expect(request?.chainId).toBe('tron/mainnet');
        expect(request?.payloads[0]).toMatchObject({ id: 'p1', type: 'prebuild' });
        expect(checkSwapBeforeSigning).toHaveBeenCalled();
    });

    it('leaves a Solana main payload that is not a coin deposit to the coin', async () => {
        expect(await prebuildSwapRequest(swap('sol/mainnet/coin', 'main'))).toBeUndefined();
    });

    const deposit = (assetId: string, meta: Record<string, unknown>) => {
        const input = swap(assetId, 'main', 'sol/mainnet');
        input.prepared.operation.payloads[0].meta = meta;
        return input;
    };
    const to = '11111111111111111111111111111112';

    it('carries a Solana coin deposit', async () => {
        checkSwapBeforeSigning.mockResolvedValueOnce(undefined);
        const request = await prebuildSwapRequest(deposit('sol/mainnet/coin', { to, value: '5' }));
        expect(request?.payloads[0]).toMatchObject({ type: 'main', meta: { to, value: '5' } });
    });

    it('leaves a Solana token deposit to the coin', async () => {
        expect(
            await prebuildSwapRequest(
                deposit('sol/mainnet/spl/mint', { to, value: '5', token: 'mint' })
            )
        ).toBeUndefined();
    });

    it('leaves a chain id the relayer does not spell as it does to the coin', async () => {
        expect(
            await prebuildSwapRequest(swap('sol/mainnet/coin', 'prebuild', 'solana:5eykt'))
        ).toBeUndefined();
    });
});

describe('sendPrebuildSwap', () => {
    it('does not sign when the emulated fee is above the confirmed one', async () => {
        order.length = 0;
        checkSwapBeforeSigning.mockImplementation(async () => {
            order.push('check');
        });
        const relayer = {
            emulatePayloads: vi.fn(async () => {
                order.push('emulate');
                return {
                    assetId: 'battery/mainnet',
                    fee: 6n,
                    expiresAt: new Date(Date.now() + 60_000),
                    operation: { id: 'op', payloads: [] }
                };
            }),
            send: vi.fn()
        };
        const request = {
            swap: swap('tron/mainnet/trc20/T', 'prebuild'),
            network: 'tron' as const,
            chainId: 'tron/mainnet',
            sender: 'sender',
            payloads: []
        };
        await expect(
            sendPrebuildSwap({
                relayer: relayer as never,
                request,
                assetId: 'battery/mainnet',
                feeKind: 'battery',
                confirmedFee: 5n,
                mnemonic: []
            })
        ).rejects.toMatchObject({ kind: 'repriced', fee: 6n } satisfies Partial<EvmGaslessError>);
        expect(order).toEqual(['check', 'emulate']);
        expect(openSwapChain).not.toHaveBeenCalled();
        expect(relayer.send).not.toHaveBeenCalled();
    });

    it('does not sign when the quote expired while the relayer answered', async () => {
        checkSwapBeforeSigning.mockResolvedValue(undefined);
        openSwapChain.mockClear();
        const expired = swap('tron/mainnet/trc20/T', 'prebuild');
        (expired.prepared as { dateExpire: string }).dateExpire = new Date(0).toISOString();
        const relayer = {
            emulatePayloads: vi.fn(async () => ({
                assetId: 'battery/mainnet',
                fee: 5n,
                expiresAt: new Date(Date.now() + 60_000),
                operation: { id: 'op', payloads: [] }
            })),
            send: vi.fn()
        };
        await expect(
            sendPrebuildSwap({
                relayer: relayer as never,
                request: {
                    swap: expired,
                    network: 'tron' as const,
                    chainId: 'tron/mainnet',
                    sender: 'sender',
                    payloads: []
                },
                assetId: 'battery/mainnet',
                feeKind: 'battery',
                confirmedFee: 5n,
                mnemonic: []
            })
        ).rejects.toMatchObject({ kind: 'expired' } satisfies Partial<EvmGaslessError>);
        expect(openSwapChain).not.toHaveBeenCalled();
        expect(relayer.send).not.toHaveBeenCalled();
    });
});
