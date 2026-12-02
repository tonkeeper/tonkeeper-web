/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { GaslessV2Operation } from '../../../batteryApi';
import { EvmGaslessCall, erc20TransferData } from '../evmGaslessCall';
import { HERMES_IMPLEMENTATIONS, verifyRelayedOperation } from '../evmGaslessVerify';

const SENDER = '0x9858effd232b4033e47d90003d41ec34ecaeda94';
const RECIPIENT = '0x1111111111111111111111111111111111111111';
const RELAYER = '0x2222222222222222222222222222222222222222';
const USDT = '0xdac17f958d2ee523a2206206994597c13d831ec7';
const WBTC = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599';
const HERMES = [...HERMES_IMPLEMENTATIONS][0];
const FEE_ASSET = `eth/mainnet/erc20/${USDT}`;
const DEADLINE = 1795618653;
const NOW_MS = (DEADLINE - 60) * 1000;

const call: EvmGaslessCall = {
    kind: 'transfer',
    chainId: 'eth/mainnet',
    sender: SENDER,
    to: RECIPIENT,
    value: 5n,
    data: '0x'
};

interface Overrides {
    authorization?: Record<string, unknown>;
    verifyingContract?: string;
    domainChainId?: number;
    calls?: unknown[];
    mode?: string;
    document?: Record<string, unknown>;
    domain?: Record<string, unknown>;
    message?: Record<string, unknown>;
    payloads?: (base: unknown[]) => unknown[];
}

// The Hermes Execute document as the relayer sends it (read from live BSC operations).
const HERMES_TYPES = {
    Call: [
        { name: 'target', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'data', type: 'bytes' }
    ],
    EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
        { name: 'chainId', type: 'uint256' },
        { name: 'verifyingContract', type: 'address' },
        { name: 'salt', type: 'bytes32' }
    ],
    Execute: [
        { name: 'mode', type: 'bytes32' },
        { name: 'calls', type: 'Call[]' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' }
    ]
};

// Batch modes as the relayer sends them (read from live BSC operations).
const MODE_BATTERY = '0x0100000000007821000100000000000000000000000000000000000000000000';
const MODE_FEE_ALL_OR_NOTHING =
    '0x0101000000007821000100000000000000000000000000000000000000000005';
const MODE_FEE_FIRST = '0x0101000000007821000100000000000000000000000000000000000000000009';

const feeCall = (target: string, amount: bigint) => ({
    target,
    value: '0',
    data: erc20TransferData(RELAYER, amount)
});

const operation = (o: Overrides = {}): GaslessV2Operation => {
    const payloads: unknown[] = [
        {
            id: 'a',
            type: 'eip7702/authorization',
            chainId: 'eth/mainnet',
            version: 1,
            meta: { chainId: 1, address: HERMES, ...o.authorization }
        },
        {
            id: 'd',
            type: 'eip7821/hermes/delegate',
            chainId: 'eth/mainnet',
            version: 1,
            meta: {
                data: {
                    primaryType: 'Execute',
                    types: HERMES_TYPES,
                    domain: {
                        name: 'Hermes',
                        version: 'v1.0.0',
                        chainId: o.domainChainId ?? 1,
                        verifyingContract: o.verifyingContract ?? SENDER,
                        salt: `0x${'0'.repeat(24)}${HERMES.slice(2)}`,
                        ...o.domain
                    },
                    message: {
                        mode: o.mode ?? MODE_BATTERY,
                        calls: o.calls ?? [{ target: RECIPIENT, value: '5', data: '0x' }],
                        nonce: '0',
                        deadline: String(DEADLINE),
                        ...o.message
                    },
                    ...o.document
                }
            }
        }
    ];
    return {
        id: 'op',
        type: 'transfer',
        payloads: o.payloads ? o.payloads(payloads) : payloads
    } as unknown as GaslessV2Operation;
};

const verify = (
    op: GaslessV2Operation,
    over: {
        feeKind?: 'battery' | 'token';
        confirmedFee?: bigint;
        feeAssetId?: string;
        now?: number;
    } = {}
) =>
    verifyRelayedOperation({
        operation: op,
        sender: SENDER,
        chainId: 1n,
        calls: [call],
        feeKind: over.feeKind ?? 'battery',
        confirmedFee: over.confirmedFee ?? 1_500_000n,
        feeAssetId: over.feeAssetId ?? FEE_ASSET,
        now: over.now ?? NOW_MS
    });

const tokenOp = (target = USDT, amount = 1_500_000n, mode = MODE_FEE_ALL_OR_NOTHING) =>
    operation({
        mode,
        calls: [feeCall(target, amount), { target: RECIPIENT, value: '5', data: '0x' }]
    });

describe('verifyRelayedOperation', () => {
    it('accepts a battery operation', () => {
        expect(() => verify(operation())).not.toThrow();
    });

    it('accepts a token operation with the fee on the fee token', () => {
        expect(() => verify(tokenOp(), { feeKind: 'token' })).not.toThrow();
    });

    it('refuses an authorization to another implementation', () => {
        const op = operation({ authorization: { address: RELAYER } });
        expect(() => verify(op)).toThrow();
    });

    it('accepts an Execute deadline up to a day ahead', () => {
        const op = operation({ message: { deadline: String(DEADLINE) } });
        expect(() => verify(op, { now: (DEADLINE - 24 * 60 * 60) * 1000 })).not.toThrow();
    });

    it.each([
        ['zero', '0'],
        ['already passed', String(DEADLINE - 120)],
        ['now', String(DEADLINE - 60)],
        ['more than a day ahead', String(DEADLINE - 60 + 24 * 60 * 60 + 1)],
        ['not a number', 'never'],
        ['missing', undefined]
    ])('refuses an Execute deadline that is %s', (_, deadline) => {
        expect(() => verify(operation({ message: { deadline } }))).toThrow(/deadline/);
    });

    it('refuses an Execute without a nonce', () => {
        expect(() => verify(operation({ message: { nonce: undefined } }))).toThrow(/deadline/);
    });

    it('refuses authorization chain id 0', () => {
        expect(() => verify(operation({ authorization: { chainId: 0 } }))).toThrow();
    });

    it('refuses an authorization for another chain', () => {
        expect(() => verify(operation({ authorization: { chainId: 56 } }))).toThrow();
    });

    it('refuses a delegate for another chain', () => {
        expect(() => verify(operation({ domainChainId: 56 }))).toThrow();
    });

    it('refuses a delegate on another account', () => {
        expect(() => verify(operation({ verifyingContract: RELAYER }))).toThrow();
    });

    it.each([
        ['target', { target: RELAYER, value: '5', data: '0x' }],
        ['value', { target: RECIPIENT, value: '6', data: '0x' }],
        ['data', { target: RECIPIENT, value: '5', data: '0x01' }]
    ])('refuses a changed call %s', (_, changed) => {
        expect(() => verify(operation({ calls: [changed] }))).toThrow();
    });

    it('refuses an extra call on battery', () => {
        expect(() => verify(tokenOp())).toThrow();
    });

    it('refuses a fee above the confirmed fee', () => {
        expect(() => verify(tokenOp(USDT, 1_500_001n), { feeKind: 'token' })).toThrow();
    });

    it('refuses a fee call on another token contract', () => {
        expect(() => verify(tokenOp(WBTC), { feeKind: 'token' })).toThrow();
    });

    it('accepts a token operation whose confirmed call interrupts after the fee', () => {
        expect(() =>
            verify(tokenOp(USDT, 1_500_000n, MODE_FEE_FIRST), { feeKind: 'token' })
        ).not.toThrow();
    });

    it('refuses a fee call placed after the confirmed call', () => {
        const op = operation({
            mode: MODE_FEE_ALL_OR_NOTHING,
            calls: [{ target: RECIPIENT, value: '5', data: '0x' }, feeCall(USDT, 1_500_000n)]
        });
        expect(() => verify(op, { feeKind: 'token' })).toThrow();
    });

    it.each([
        ['battery with a try mode', operation({ mode: MODE_FEE_ALL_OR_NOTHING }), 'battery'],
        ['token with the battery mode', tokenOp(USDT, 1_500_000n, MODE_BATTERY), 'token'],
        ['a missing mode', operation({ mode: '' }), 'battery']
    ] as const)('refuses %s', (_, op, feeKind) => {
        expect(() => verify(op, { feeKind })).toThrow(/execute mode/);
    });

    it('accepts an already delegated account with no authorization payload', () => {
        expect(() => verify(operation({ payloads: base => base.slice(1) }))).not.toThrow();
    });

    it.each([
        ['another primary type', { document: { primaryType: 'PackedUserOperation' } }],
        ['an extra type', { document: { types: { ...HERMES_TYPES, PackedUserOperation: [] } } }],
        [
            'changed Execute fields',
            {
                document: {
                    types: { ...HERMES_TYPES, Execute: HERMES_TYPES.Execute.slice(0, 3) }
                }
            }
        ],
        ['no types', { document: { types: undefined } }]
    ])('refuses a delegate document with %s', (_, o) => {
        expect(() => verify(operation(o as Overrides))).toThrow(/delegate types/);
    });

    it.each([
        ['another name', { domain: { name: 'Account' } }],
        ['another version', { domain: { version: 'v2.0.0' } }],
        ['another salt', { domain: { salt: `0x${'0'.repeat(24)}${RELAYER.slice(2)}` } }]
    ])('refuses a delegate domain with %s', (_, o) => {
        expect(() => verify(operation(o as Overrides))).toThrow(/delegate domain/);
    });

    it.each([
        ['two authorizations', (base: unknown[]) => [base[0], ...base]],
        [
            'an unknown payload',
            (base: unknown[]) => [
                ...base,
                { id: 'x', type: 'main', chainId: 'eth/mainnet', version: 1, meta: {} }
            ]
        ],
        [
            'a payload on another chain',
            (base: unknown[]) => [{ ...(base[0] as object), chainId: 'bsc/mainnet' }, base[1]]
        ],
        [
            'another payload version',
            (base: unknown[]) => [{ ...(base[0] as object), version: 2 }, base[1]]
        ]
    ])('refuses an operation with %s', (_, payloads) => {
        expect(() => verify(operation({ payloads }))).toThrow(/payloads/);
    });
});
