/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { EvmFeeMethod } from '../../../evm-gasless/evmGaslessFees';
import {
    perpsDepositBatteryRoute,
    perpsDepositFeeOffers,
    perpsDepositRelayCalls,
    perpsRelayedMaxUnits,
    resolvePerpsFeeKey
} from '../perpsDepositFeeMethod';
import type { PerpsDepositQuote } from '../perpsDepositQuote';

const method = (over: Partial<EvmFeeMethod> & Pick<EvmFeeMethod, 'kind'>): EvmFeeMethod => ({
    symbol: 'X',
    decimals: 6,
    fee: 10n,
    available: true,
    insufficient: false,
    ...over
});

const battery = (over: Partial<EvmFeeMethod> = {}) =>
    method({ kind: 'battery', relayerAssetId: 'battery/mainnet', decimals: 0, ...over });
const coin = (over: Partial<EvmFeeMethod> = {}) => method({ kind: 'coin', ...over });
const token = (over: Partial<EvmFeeMethod> = {}) =>
    method({ kind: 'token', relayerAssetId: 'eth/mainnet/erc20/0xdac1', ...over });

const quote = (network: string, payloads: unknown[]): PerpsDepositQuote =>
    ({
        sender: '0xsender',
        sourceAsset: { network },
        payloads
    } as unknown as PerpsDepositQuote);

describe('perpsDepositRelayCalls', () => {
    it('lists the approval and the payment of an EVM deposit as calls in order', () => {
        const calls = perpsDepositRelayCalls(
            quote('eth', [
                {
                    payloadId: 'p1',
                    kind: 'approval',
                    to: '0xtoken',
                    valueUnits: 0n,
                    data: '0x095e'
                },
                { payloadId: 'p2', kind: 'main', to: '0xdepository', valueUnits: 5n, data: '0xaa' }
            ])
        );
        expect(calls).toEqual([
            {
                kind: 'swap',
                chainId: 'eth/mainnet',
                sender: '0xsender',
                to: '0xtoken',
                value: 0n,
                data: '0x095e'
            },
            {
                kind: 'swap',
                chainId: 'eth/mainnet',
                sender: '0xsender',
                to: '0xdepository',
                value: 5n,
                data: '0xaa'
            }
        ]);
    });

    it('is undefined off the EVM chains, so TRON, TON and Bitcoin get no Battery', () => {
        const main = [{ payloadId: 'p1', kind: 'main', to: 'x', valueUnits: 1n, data: '0x' }];
        expect(perpsDepositRelayCalls(quote('tron', main))).toBeUndefined();
        expect(perpsDepositRelayCalls(quote('ton', main))).toBeUndefined();
        expect(perpsDepositRelayCalls(quote('btc', main))).toBeUndefined();
    });

    it('is undefined for a delegated or prebuilt payment', () => {
        const delegation = { chainId: 1, address: '0xhermes', nonce: 0 };
        expect(
            perpsDepositRelayCalls(
                quote('eth', [{ payloadId: 'p1', kind: 'main', to: '0xa', delegation }])
            )
        ).toBeUndefined();
        expect(
            perpsDepositRelayCalls(quote('bsc', [{ payloadId: 'p1', kind: 'prebuilt', to: '' }]))
        ).toBeUndefined();
    });
});

describe('resolvePerpsFeeKey', () => {
    it('keeps the saved method while it can pay', () => {
        expect(resolvePerpsFeeKey('external', [battery(), coin()])).toBe('external');
    });

    it('falls back to the first method that can pay', () => {
        const methods = [battery({ insufficient: true }), coin(), token()];
        expect(resolvePerpsFeeKey('battery', methods)).toBe('external');
        expect(resolvePerpsFeeKey(undefined, [battery(), coin()])).toBe('battery');
    });

    it('lets Battery pay when the coin fee cannot be priced', () => {
        expect(resolvePerpsFeeKey('external', [battery(), coin({ available: false })])).toBe(
            'battery'
        );
    });

    it('keeps a saved Battery that is short of charges when nothing else can pay', () => {
        const methods = [battery({ insufficient: true }), coin({ available: false })];
        expect(resolvePerpsFeeKey('battery', methods)).toBe('battery');
        expect(resolvePerpsFeeKey(undefined, methods)).toBe('battery');
    });

    it('is undefined with no methods', () => {
        expect(resolvePerpsFeeKey('battery', [])).toBeUndefined();
    });
});

describe('perpsDepositFeeOffers', () => {
    it('reports Battery, its sufficiency and a fee token', () => {
        expect(perpsDepositFeeOffers([battery(), coin(), token()])).toEqual({
            batteryOffered: true,
            batterySufficient: true,
            gaslessOffered: true
        });
        expect(perpsDepositFeeOffers([battery({ insufficient: true }), coin()])).toEqual({
            batteryOffered: true,
            batterySufficient: false,
            gaslessOffered: false
        });
    });

    it('reports nothing offered when only the coin is listed', () => {
        expect(perpsDepositFeeOffers([coin()])).toEqual({
            batteryOffered: false,
            batterySufficient: undefined,
            gaslessOffered: false
        });
    });
});

describe('perpsRelayedMaxUnits', () => {
    it('takes the fee off a balance paid in the same token', () => {
        expect(
            perpsRelayedMaxUnits({
                balanceUnits: 100n,
                method: token({ fee: 7n }),
                paysInSentToken: true
            })
        ).toBe(93n);
    });

    it('keeps the whole balance when Battery or another token pays', () => {
        expect(
            perpsRelayedMaxUnits({ balanceUnits: 100n, method: battery(), paysInSentToken: false })
        ).toBe(100n);
        expect(
            perpsRelayedMaxUnits({
                balanceUnits: 100n,
                method: token(),
                paysInSentToken: false
            })
        ).toBe(100n);
    });

    it.each([5n, 7n])('keeps a balance of %s that a fee of 7 takes whole', balanceUnits => {
        expect(
            perpsRelayedMaxUnits({
                balanceUnits,
                method: token({ fee: 7n }),
                paysInSentToken: true
            })
        ).toBe(balanceUnits);
    });
});

const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const transferData = (amount: bigint) =>
    `0xa9059cbb${'0'.repeat(24)}${'ab'.repeat(20)}${amount.toString(16).padStart(64, '0')}`;

const tokenQuote = (network: string, tokenAddress: string | undefined, payloads: unknown[]) =>
    ({
        sender: 'sender',
        sourceAmountUnits: 5n,
        sourceAsset: { network, tokenAddress },
        payloads
    } as unknown as PerpsDepositQuote);

const tronQuote = (data: string) =>
    tokenQuote('tron', USDT, [{ payloadId: 'p', kind: 'main', to: USDT, valueUnits: 0n, data }]);

describe('perpsDepositBatteryRoute', () => {
    it('turns the messages of a TON jetton deposit into wallet messages', () => {
        const route = perpsDepositBatteryRoute(
            tokenQuote('ton', 'EQjetton', [
                { payloadId: 'p', kind: 'main', to: 'EQdepot', valueUnits: 7n, data: 'te6c' }
            ])
        );
        expect(route).toEqual({
            kind: 'ton',
            messages: [{ address: 'EQdepot', amount: '7', payload: 'te6c' }]
        });
    });

    it('offers no Battery for a TON coin deposit', () => {
        const payloads = [{ payloadId: 'p', kind: 'main', to: 'EQd', valueUnits: 7n }];
        expect(perpsDepositBatteryRoute(tokenQuote('ton', undefined, payloads))).toBeUndefined();
    });

    it('reads the recipient and amount of a TRON USDT transfer', () => {
        const route = perpsDepositBatteryRoute(tronQuote(transferData(5n)));
        expect(route).toMatchObject({ kind: 'tron', amountUnits: 5n });
        expect(route?.kind === 'tron' && route.recipient).toMatch(/^T[1-9A-HJ-NP-Za-km-z]{33}$/);
    });

    it('offers no Battery when the TRON call is not the quoted transfer', () => {
        expect(perpsDepositBatteryRoute(tronQuote(transferData(6n)))).toBeUndefined();
        expect(perpsDepositBatteryRoute(tronQuote('0xdeadbeef'))).toBeUndefined();
        expect(perpsDepositBatteryRoute(tokenQuote('tron', USDT, []))).toBeUndefined();
    });
});
