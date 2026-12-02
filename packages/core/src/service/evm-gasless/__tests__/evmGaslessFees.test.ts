/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import {
    buildTokenAndBatteryMethods,
    canPay,
    findHeldAsset,
    maxSendAmount
} from '../evmGaslessFees';
import type { EvmGaslessEstimate } from '../evmGaslessRelayer';

const BSC_USDT = '0x55d398326f99059ff775485246999027b3197955';
const estimate = (over: Partial<EvmGaslessEstimate>): EvmGaslessEstimate => ({
    assetId: `bsc/mainnet/erc20/${BSC_USDT}`,
    symbol: 'USDT',
    name: 'Tether',
    decimals: 18,
    fee: 100n,
    available: true,
    isBattery: false,
    ...over
});
const heldUsdt = (balance: bigint) => ({
    assetId: `bsc/mainnet/bep20/${BSC_USDT}`,
    balance,
    symbol: 'USD₮',
    decimals: 18
});
const battery = estimate({
    assetId: 'battery/mainnet',
    symbol: 'BATTERY',
    fee: 3n,
    isBattery: true
});

describe('evm gasless fee methods', () => {
    it('matches a bep20 holding to the relayer erc20 id, in any casing', () => {
        const held = [
            {
                assetId: `bsc/mainnet/bep20/${BSC_USDT.toUpperCase().replace('0X', '0x')}`,
                balance: 1000n
            }
        ];
        expect(findHeldAsset(held, `bsc/mainnet/erc20/${BSC_USDT}`)).toBe(held[0]);
    });

    it('lists the battery first and marks the held token', () => {
        const methods = buildTokenAndBatteryMethods({
            estimates: [estimate({}), battery],
            held: [heldUsdt(1000n)],
            sentAssetId: 'bsc/mainnet/coin',
            sentAmount: 1n,
            batteryCharges: 10n
        });
        expect(methods.map(m => m.kind)).toEqual(['battery', 'token']);
        expect(methods[1].walletAssetId).toBe(`bsc/mainnet/bep20/${BSC_USDT}`);
        expect(methods.every(canPay)).toBe(true);
    });

    it('marks an empty battery insufficient and offers no token the wallet does not hold', () => {
        const methods = buildTokenAndBatteryMethods({
            estimates: [battery, estimate({})],
            held: [],
            sentAssetId: 'bsc/mainnet/coin',
            sentAmount: 1n,
            batteryCharges: 0n
        });
        expect(methods.map(m => [m.kind, m.insufficient])).toEqual([['battery', true]]);
    });

    it('reads a token fee in the wallet symbol and decimals, not the relayer ones', () => {
        const [method] = buildTokenAndBatteryMethods({
            estimates: [estimate({ symbol: 'FAKE' })],
            held: [heldUsdt(1000n)],
            sentAssetId: 'bsc/mainnet/coin',
            sentAmount: 0n,
            batteryCharges: undefined
        });
        expect(method).toMatchObject({ kind: 'token', symbol: 'USD₮', decimals: 18 });
    });

    it('offers no token fee when the relayer counts the token in other decimals', () => {
        const methods = buildTokenAndBatteryMethods({
            estimates: [estimate({ decimals: 30, fee: 1000n }), battery],
            held: [heldUsdt(1000n)],
            sentAssetId: 'bsc/mainnet/coin',
            sentAmount: 0n,
            batteryCharges: 10n
        });
        expect(methods.map(m => m.kind)).toEqual(['battery']);
    });

    it('needs the fee next to the amount when both come out of the sent token', () => {
        const [method] = buildTokenAndBatteryMethods({
            estimates: [estimate({})],
            held: [heldUsdt(1000n)],
            sentAssetId: `bsc/mainnet/bep20/${BSC_USDT}`,
            sentAmount: 950n,
            batteryCharges: undefined
        });
        expect(method.insufficient).toBe(true);
    });

    it('sends a coin MAX whole when the battery or a token pays', () => {
        const base = {
            balance: 500n,
            isCoin: true,
            sentAssetId: 'eth/mainnet/coin',
            coinMaxAmount: 480n
        };
        expect(maxSendAmount({ ...base, method: { kind: 'battery', fee: 3n } })).toBe(500n);
        expect(maxSendAmount({ ...base, method: { kind: 'token', fee: 3n } })).toBe(500n);
        expect(maxSendAmount({ ...base, method: { kind: 'coin', fee: 20n } })).toBe(480n);
    });

    it('takes a token fee out of a MAX of the same token, never below zero', () => {
        const sent = `eth/mainnet/erc20/${BSC_USDT}`;
        const method = { kind: 'token' as const, fee: 30n, walletAssetId: sent };
        expect(maxSendAmount({ balance: 100n, isCoin: false, method, sentAssetId: sent })).toBe(
            70n
        );
        expect(maxSendAmount({ balance: 10n, isCoin: false, method, sentAssetId: sent })).toBe(0n);
    });
});
