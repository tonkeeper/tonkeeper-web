/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

import type { Account, ChainMediator, Operation } from '@tonkeeper/chainkit';
import {
    CrossSwapAggregator,
    CrossSwapQuotedRoute,
    CrossSwapRiskLevel,
    CrossSwapRouteType,
    CrossSwapValidationStatus
} from '../../../swapsApiGenerated';
import type {
    CrossSwapAsset,
    CrossSwapPrepared,
    CrossSwapWirePayload
} from '../../../swapsApi/SwapService';
import {
    checkPreparedSwap,
    evmSwapCallFields,
    isSplitTonSwapRoute,
    isTonJettonDepositRoute,
    MultichainSwapConfirmation,
    parseSwapOperation,
    swapCoinSpend,
    swapHasApproval,
    swapMaxAfterFee,
    swapMinimumLeftover,
    swapMinimumReceiveAmount,
    acceptedSwapTerms,
    routeAsPrepared,
    swapPriceChange,
    SwapOperationRefusedError,
    tonSwapMessages,
    validateSwapOperation
} from '../multichainSwapOperation';

const kit = vi.hoisted(() => {
    class Spend {
        constructor(readonly asset: unknown, readonly amount: bigint) {}
    }
    class Intent {
        static Spend = Spend;

        static Source = { Wallet: 'wallet' };

        constructor(
            readonly spends: Spend[],
            readonly receive: unknown,
            readonly source: unknown
        ) {}
    }
    return { Intent, Operation: { Companion: { parseWith: vi.fn() } } };
});

vi.mock('../../../chains/chainkitLoader', () => ({
    chainkit: () => kit,
    loadChainkit: vi.fn()
}));

const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const LATER = '2026-12-08T12:01:00.000Z';

const TON_WALLET = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const TON_WALLET_RAW = '0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';
const ROUTER = '0x1b6257cae4192e62b629efca21771be3d759183d';
const USDT_ETH = 'eth/mainnet/erc20/0xdac17f958d2ee523a2206206994597c13d831ec7';

const asset = (assetId: string) =>
    ({ assetId, chainId: assetId.split('/').slice(0, 2).join('/') } as CrossSwapAsset);

const tonMain = (meta: Record<string, unknown>, id = 'p1'): CrossSwapWirePayload => ({
    id,
    type: 'main',
    chain_id: 'ton/mainnet',
    version: 1,
    meta
});

const evmMain = (meta: Record<string, unknown>, id = 'p1'): CrossSwapWirePayload => ({
    id,
    type: 'main',
    chain_id: 'eth/mainnet',
    version: 1,
    meta
});

const route = (overrides: Partial<CrossSwapQuotedRoute> = {}): CrossSwapQuotedRoute => ({
    routeId: 'route',
    aggregator: CrossSwapAggregator.Omniston,
    routeType: CrossSwapRouteType.SameChainSwap,
    sourceAmount: '1000',
    estimatedDestinationAmount: '100',
    minimumDestinationAmount: '90',
    legs: [],
    dateExpire: LATER,
    riskLevel: CrossSwapRiskLevel.Low,
    ...overrides
});

const prepared = (
    payloads: CrossSwapWirePayload[],
    overrides: Partial<CrossSwapPrepared> = {}
): CrossSwapPrepared => ({
    routeId: 'route',
    aggregator: CrossSwapAggregator.Omniston,
    operation: { id: 'route', payloads },
    humanSummary: {
        action: 'swap',
        spendAsset: 'ton/mainnet/coin',
        spendAmount: '1000',
        receiveAsset: `ton/mainnet/jetton/${TON_WALLET_RAW}`,
        recipientAddress: TON_WALLET
    },
    validationStatus: CrossSwapValidationStatus.Validated,
    dateExpire: LATER,
    ...overrides
});

const tonSwap = (
    payloads: CrossSwapWirePayload[] = [tonMain({ to: TON_WALLET, value: '1000' })],
    overrides: Partial<MultichainSwapConfirmation> = {}
): MultichainSwapConfirmation => ({
    sourceAsset: asset('ton/mainnet/coin'),
    destinationAsset: asset(`ton/mainnet/jetton/${TON_WALLET_RAW}`),
    destinationAddress: TON_WALLET_RAW,
    prepared: prepared(payloads),
    route: route(),
    unlimitedApproval: false,
    spendLimit: 1000n,
    ...overrides
});

const withPrepared = (
    swap: MultichainSwapConfirmation,
    overrides: Partial<CrossSwapPrepared>
): MultichainSwapConfirmation => ({ ...swap, prepared: { ...swap.prepared, ...overrides } });

const withSummary = (
    swap: MultichainSwapConfirmation,
    summary: Partial<CrossSwapPrepared['humanSummary']>
): MultichainSwapConfirmation =>
    withPrepared(swap, { humanSummary: { ...swap.prepared.humanSummary, ...summary } });

describe('swapMaxAfterFee', () => {
    it('keeps the fee and a fifth more', () => {
        expect(swapMaxAfterFee(1000n, 100n)).toBe(880n);
    });

    it('keeps the bare fee when the margin does not fit', () => {
        expect(swapMaxAfterFee(110n, 100n)).toBe(10n);
    });

    it('keeps the rent of a Solana account on top of the fee', () => {
        const rent = swapMinimumLeftover('sol/mainnet');
        expect(rent).toBe(650_240n);
        expect(swapMaxAfterFee(61_357_635n, 5_030n, rent)).toBe(60_701_359n);
    });

    it('empties a Solana account that cannot keep its rent', () => {
        expect(swapMaxAfterFee(600_000n, 5_000n, swapMinimumLeftover('sol/mainnet'))).toBe(
            595_000n
        );
    });

    it('keeps no minimum on other chains', () => {
        expect(swapMinimumLeftover('eth/mainnet')).toBe(0n);
        expect(swapMinimumLeftover('ton/mainnet')).toBe(0n);
    });

    it('is nothing when the balance does not cover the fee', () => {
        expect(swapMaxAfterFee(100n, 100n)).toBeUndefined();
    });
});

describe('checkPreparedSwap', () => {
    it('passes the prepared route the user confirmed', () => {
        expect(() => checkPreparedSwap(tonSwap(), NOW)).not.toThrow();
    });

    it('refuses a route the backend did not validate', () => {
        const swap = withPrepared(tonSwap(), {
            validationStatus: CrossSwapValidationStatus.Pending
        });
        expect(() => checkPreparedSwap(swap, NOW)).toThrow(/not validated/);
    });

    it('refuses a route at its expiry', () => {
        const swap = withPrepared(tonSwap(), { dateExpire: '2026-12-08T12:00:01.000Z' });
        expect(() => checkPreparedSwap(swap, NOW)).toThrow(/expired/);
    });

    it('refuses an operation prepared for another route', () => {
        const swap = tonSwap();
        const other = withPrepared(swap, {
            operation: { ...swap.prepared.operation, id: 'other' }
        });
        expect(() => checkPreparedSwap(other, NOW)).toThrow(SwapOperationRefusedError);
        expect(() =>
            checkPreparedSwap({ ...swap, route: route({ routeId: 'other' }) }, NOW)
        ).toThrow(SwapOperationRefusedError);
    });

    it('refuses a payload on another chain or of another type', () => {
        expect(() =>
            checkPreparedSwap(tonSwap([evmMain({ to: ROUTER, value: '1' })]), NOW)
        ).toThrow(SwapOperationRefusedError);
        expect(() =>
            checkPreparedSwap(
                tonSwap([{ ...tonMain({ to: TON_WALLET, value: '1' }), type: 'sign_data' }]),
                NOW
            )
        ).toThrow(SwapOperationRefusedError);
    });

    it('refuses a Bitcoin payload that needs a memo', () => {
        const btcSwap = (memo?: string) => {
            const swap = tonSwap(
                [
                    {
                        id: 'p1',
                        type: 'main',
                        chain_id: 'btc/mainnet',
                        version: 1,
                        meta: { to: 'bc1q', value: '1000', memo }
                    }
                ],
                { sourceAsset: asset('btc/mainnet/coin') }
            );
            return withSummary(swap, { spendAsset: 'btc/mainnet/coin' });
        };
        expect(() => checkPreparedSwap(btcSwap('=:ETH.ETH:0x1'), NOW)).toThrow(/needs a memo/);
        expect(() => checkPreparedSwap(btcSwap(), NOW)).not.toThrow();
        expect(() => checkPreparedSwap(btcSwap(' '), NOW)).not.toThrow();
    });

    it('refuses a summary of another pair or recipient', () => {
        expect(() =>
            checkPreparedSwap(withSummary(tonSwap(), { spendAsset: USDT_ETH }), NOW)
        ).toThrow(/spends another asset/);
        expect(() =>
            checkPreparedSwap(withSummary(tonSwap(), { receiveAsset: 'ton/mainnet/coin' }), NOW)
        ).toThrow(/receives another asset/);
        expect(() =>
            checkPreparedSwap(
                withSummary(tonSwap(), {
                    recipientAddress: `0:${'0'.repeat(64)}`
                }),
                NOW
            )
        ).toThrow(/another recipient/);
    });

    it('refuses an approval past the spend limit unless an unlimited one was asked for', () => {
        const swap = withSummary(tonSwap(), { approvalAmount: '1001', approvalSpender: ROUTER });
        expect(() => checkPreparedSwap(swap, NOW)).toThrow(/approves more/);
        expect(() => checkPreparedSwap({ ...swap, unlimitedApproval: true }, NOW)).not.toThrow();
        expect(() =>
            checkPreparedSwap(withSummary(swap, { approvalAmount: '1000' }), NOW)
        ).not.toThrow();
    });
});

describe('parseSwapOperation', () => {
    it('hands chain-kit the operation as the backend sent it, bound to the route', () => {
        const swap = tonSwap();
        parseSwapOperation(swap.prepared);
        expect(kit.Operation.Companion.parseWith).toHaveBeenCalledWith(
            'route',
            JSON.stringify(swap.prepared.operation)
        );
    });
});

describe('validateSwapOperation', () => {
    const operation = {} as Operation;
    const account = { asset: 'ton-coin' } as unknown as Account;
    const mediator = (finding: unknown) => {
        const validate = vi.fn().mockResolvedValue(finding);
        return {
            validate,
            mediator: { operation: { validate } } as unknown as Pick<ChainMediator, 'operation'>
        };
    };
    const limits = { spendLimit: 1000n, unlimitedApproval: false };

    it('states the confirmed spend of the account as the intent', async () => {
        const { validate, mediator: m } = mediator(null);
        await validateSwapOperation(m, operation, account, limits);
        const intent = validate.mock.calls[0][2];
        expect(intent.spends).toEqual([{ asset: 'ton-coin', amount: 1000n }]);
        expect(intent.source).toBe('wallet');
    });

    it('blocks signing on a refused finding', async () => {
        const { mediator: m } = mediator({
            type: 'Overspend',
            refused: true,
            info: false,
            message: 'spends more than the intent'
        });
        await expect(validateSwapOperation(m, operation, account, limits)).rejects.toMatchObject({
            name: 'SwapOperationRefusedError',
            finding: 'Overspend'
        });
    });

    it('blocks a change that shares the account with other keys, though it is only a warning', async () => {
        const { mediator: m } = mediator({
            type: 'PermissionShared',
            refused: false,
            info: false,
            message: 'shares the account'
        });
        await expect(validateSwapOperation(m, operation, account, limits)).rejects.toMatchObject({
            name: 'SwapOperationRefusedError',
            finding: 'PermissionShared'
        });
    });

    it('blocks an unlimited approval the user did not ask for', async () => {
        const { mediator: m } = mediator({
            type: 'Approval',
            refused: false,
            info: true,
            message: 'unlimited approval'
        });
        await expect(validateSwapOperation(m, operation, account, limits)).rejects.toBeInstanceOf(
            SwapOperationRefusedError
        );
        await expect(
            validateSwapOperation(m, operation, account, { ...limits, unlimitedApproval: true })
        ).resolves.toBeUndefined();
    });
});

describe('swapMinimumReceiveAmount', () => {
    it('takes the prepared minimum over the quoted one', () => {
        const swap = withSummary(tonSwap(), { minimumReceiveAmount: '85' });
        expect(swapMinimumReceiveAmount(route(), swap.prepared)).toBe('85');
        expect(swapMinimumReceiveAmount(route(), undefined)).toBe('90');
        expect(
            swapMinimumReceiveAmount(
                route(),
                withSummary(tonSwap(), { minimumReceiveAmount: '8.5' }).prepared
            )
        ).toBe('90');
    });
});

describe('routeAsPrepared', () => {
    it('keeps the quote when the operation states nothing', () => {
        expect(routeAsPrepared(route(), undefined)).toEqual(route());
        const same = routeAsPrepared(route(), tonSwap().prepared);
        expect(same.estimatedDestinationAmount).toBe(route().estimatedDestinationAmount);
        expect(same.minimumDestinationAmount).toBe(route().minimumDestinationAmount);
    });

    it('takes what the operation receives, and never a minimum above it', () => {
        const swap = withSummary(tonSwap(), { receiveAmount: '80', minimumReceiveAmount: '85' });
        const repriced = routeAsPrepared(route(), swap.prepared);
        expect(repriced.estimatedDestinationAmount).toBe('80');
        expect(repriced.minimumDestinationAmount).toBe('80');
    });
});

describe('swapPriceChange', () => {
    const tapped = { receive: 10000n, minimum: 9900n, spend: 500n };

    it('passes drift and a better price', () => {
        expect(swapPriceChange(tapped, { ...tapped, receive: 9990n }, false)).toBeUndefined();
        expect(swapPriceChange(tapped, { ...tapped, receive: 12000n }, false)).toBeUndefined();
    });

    it('asks about a notable drop in what is received', () => {
        expect(swapPriceChange(tapped, { ...tapped, receive: 9989n }, false)).toBe('receive');
        expect(swapPriceChange(tapped, { ...tapped, receive: 9999n }, true)).toBe('receive');
    });

    it('asks about more to pay for an exact amount to receive', () => {
        expect(swapPriceChange(tapped, { ...tapped, spend: 501n }, true)).toBe('pay');
        expect(swapPriceChange(tapped, { ...tapped, spend: 501n }, false)).toBeUndefined();
    });

    it('asks about a minimum that fell by more than the received amount did', () => {
        expect(swapPriceChange(tapped, { ...tapped, minimum: 9000n }, false)).toBe('minimum');
        expect(swapPriceChange(tapped, { ...tapped, minimum: 9895n }, false)).toBeUndefined();
    });

    it('holds the minimum to the quote after another change was accepted', () => {
        const current = { receive: 9000n, minimum: 5000n, spend: 500n };
        const accepted = acceptedSwapTerms(tapped, current, 'receive');
        expect(accepted).toEqual({ receive: 9000n, minimum: 8910n, spend: 500n });
        expect(swapPriceChange(accepted, current, false)).toBe('minimum');
        expect(
            swapPriceChange(acceptedSwapTerms(accepted, current, 'minimum'), current, false)
        ).toBeUndefined();
    });
});

describe('swapHasApproval', () => {
    it('reads the approval off the summary', () => {
        expect(swapHasApproval(tonSwap().prepared)).toBe(false);
        expect(swapHasApproval(withSummary(tonSwap(), { approvalSpender: ROUTER }).prepared)).toBe(
            true
        );
    });
});

describe('TON route readers', () => {
    const batch: CrossSwapWirePayload = {
        id: 'b1',
        type: 'batch',
        chain_id: 'ton/mainnet',
        version: 1,
        meta: {
            calls: [
                { type: 'main', meta: { to: TON_WALLET, value: '600', body: 'te6cA' } },
                { type: 'main', meta: { to: TON_WALLET, value: '400' } }
            ]
        }
    };

    it('reads the messages of a single payload and of a batch', () => {
        expect(tonSwapMessages(prepared([tonMain({ to: TON_WALLET, value: '1000' })]))).toEqual([
            { address: TON_WALLET, amount: '1000', payload: undefined }
        ]);
        expect(tonSwapMessages(prepared([batch]))).toEqual([
            { address: TON_WALLET, amount: '600', payload: 'te6cA' },
            { address: TON_WALLET, amount: '400', payload: undefined }
        ]);
    });

    it('refuses to relay a message with a field the senders would drop', () => {
        expect(() =>
            tonSwapMessages(
                prepared([tonMain({ to: TON_WALLET, value: '1000', state_init: 'te6c' })])
            )
        ).toThrow(/state_init/);
    });

    it('refuses a value that is not a decimal string', () => {
        expect(() => tonSwapMessages(prepared([tonMain({ to: TON_WALLET, value: 1000 })]))).toThrow(
            /value/
        );
    });

    it('tells a split route and a jetton deposit apart', () => {
        expect(isSplitTonSwapRoute(prepared([batch]))).toBe(true);
        expect(isSplitTonSwapRoute(prepared([tonMain({ to: TON_WALLET, value: '1' })]))).toBe(
            false
        );
        const jetton = prepared([tonMain({ to: TON_WALLET, value: '5', token: TON_WALLET_RAW })]);
        expect(isTonJettonDepositRoute(jetton)).toBe(true);
        expect(isTonJettonDepositRoute(prepared([batch]))).toBe(false);
    });
});

describe('evmSwapCallFields', () => {
    it('reads the calls in signing order', () => {
        const fields = evmSwapCallFields(
            prepared([
                evmMain({ to: USDT_ETH.split('/')[3], value: '0', data: '0x095ea7b3' }, 'approve'),
                evmMain({ to: ROUTER, value: '7', data: '0xabcdef' }, 'swap')
            ])
        );
        expect(fields).toEqual([
            { to: USDT_ETH.split('/')[3], value: 0n, data: '0x095ea7b3' },
            { to: ROUTER, value: 7n, data: '0xabcdef' }
        ]);
    });

    it('refuses a call with an authorization or off the EVM chains', () => {
        expect(() =>
            evmSwapCallFields(prepared([evmMain({ to: ROUTER, value: '0', authorization: {} })]))
        ).toThrow(/authorization/);
        expect(() =>
            evmSwapCallFields(prepared([tonMain({ to: TON_WALLET, value: '1' })]))
        ).toThrow(/not an EVM call/);
    });
});

describe('swapCoinSpend', () => {
    it('sums the coin the TON messages carry, gas included', () => {
        const swap = tonSwap([
            tonMain({ to: TON_WALLET, value: '1000' }, 'a'),
            tonMain({ to: TON_WALLET, value: '250' }, 'b')
        ]);
        expect(swapCoinSpend(swap.sourceAsset, swap.prepared)).toBe(1250n);
    });

    it('reads native value an EVM router call asks for on a token swap', () => {
        const fields = prepared([
            evmMain({ to: ROUTER, value: '0', data: '0x095ea7b3' }, 'approve'),
            evmMain({ to: ROUTER, value: '300', data: '0xabcdef' }, 'swap')
        ]);
        expect(swapCoinSpend(asset(USDT_ETH), fields)).toBe(300n);
    });

    it('is unknown for a jetton transfer and a chain whose value is the token', () => {
        const jetton = prepared([tonMain({ to: TON_WALLET, value: '5', token: TON_WALLET_RAW })]);
        expect(swapCoinSpend(asset('ton/mainnet/coin'), jetton)).toBeUndefined();
        expect(
            swapCoinSpend(
                asset('tron/mainnet/trc20/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'),
                prepared([])
            )
        ).toBeUndefined();
        expect(swapCoinSpend(asset('ton/mainnet/coin'), undefined)).toBeUndefined();
    });
});
