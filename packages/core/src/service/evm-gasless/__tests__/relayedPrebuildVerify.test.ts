/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { decodeBase58, encodeBase58 } from 'ethers';
import type { GaslessV2Operation, GaslessV2Payload } from '../../../batteryApi';
import { tronAddressHex, verifyPrebuildOperation } from '../relayedPrebuildVerify';

const TRON_SENDER = 'TJRyWwFs9wTFGZg3JbrVriFbNfCug5tDeC';
const TRON_USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

const varint = (value: number | bigint): number[] => {
    let rest = BigInt(value);
    const out: number[] = [];
    while (rest >= 0x80n) {
        out.push(Number(rest & 0x7fn) | 0x80);
        rest >>= 7n;
    }
    return [...out, Number(rest)];
};
const lengthDelimited = (field: number, bytes: number[]) => [
    ...varint(field * 8 + 2),
    ...varint(bytes.length),
    ...bytes
];
const varintField = (field: number, value: number | bigint) => [
    ...varint(field * 8),
    ...varint(value)
];
const hexBytes = (hex: string) => (hex.match(/../g) ?? []).map(b => parseInt(b, 16));
const text = (value: string) => [...new TextEncoder().encode(value)];

interface TronTxFields {
    owner: string;
    target: string;
    callData?: string;
    value?: number;
    feeLimit?: number;
    tokenValue?: number;
}

/** A TRON transaction as the node spells it; `rawJson` is what the untrusted JSON claims. */
const tronTx = (fields: TronTxFields, rawJson?: unknown, txID?: string) => {
    const trigger = fields.callData !== undefined;
    const body = trigger
        ? [
              ...lengthDelimited(1, hexBytes(fields.owner)),
              ...lengthDelimited(2, hexBytes(fields.target)),
              ...(fields.value ? varintField(3, fields.value) : []),
              ...lengthDelimited(4, hexBytes(fields.callData!)),
              ...(fields.tokenValue ? varintField(5, fields.tokenValue) : [])
          ]
        : [
              ...lengthDelimited(1, hexBytes(fields.owner)),
              ...lengthDelimited(2, hexBytes(fields.target)),
              ...varintField(3, fields.value ?? 0)
          ];
    const any = [
        ...lengthDelimited(
            1,
            text(
                trigger
                    ? 'type.googleapis.com/protocol.TriggerSmartContract'
                    : 'type.googleapis.com/protocol.TransferContract'
            )
        ),
        ...lengthDelimited(2, body)
    ];
    const contract = [...varintField(1, trigger ? 31 : 1), ...lengthDelimited(2, any)];
    const raw = Uint8Array.from([
        ...varintField(8, 1_700_000_000_000),
        ...lengthDelimited(11, contract),
        ...(fields.feeLimit ? varintField(18, fields.feeLimit) : [])
    ]);
    return JSON.stringify({
        raw_data: rawJson ?? {},
        raw_data_hex: bytesToHex(raw),
        txID: txID ?? bytesToHex(sha256(raw))
    });
};

const payload = (type: string, meta: Record<string, unknown>, id = 'p1'): GaslessV2Payload => ({
    id,
    type,
    chainId: 'tron/mainnet',
    version: 1,
    meta
});

const operation = (payloads: GaslessV2Payload[]) =>
    ({ id: 'op', payloads } as unknown as GaslessV2Operation);

const tronArgs = (route: GaslessV2Payload[], returned: GaslessV2Payload[]) => ({
    network: 'tron' as const,
    operation: operation(returned),
    payloads: route,
    sender: TRON_SENDER,
    sourceIsCoin: false,
    spendLimit: 100n
});

describe('verifyPrebuildOperation on TRON', () => {
    const data = '{"raw_data":{"contract":[]}}';

    it('accepts the route transaction byte for byte', () => {
        const route = [payload('prebuild', { data: mainTx({}) })];
        expect(() => verifyPrebuildOperation(tronArgs(route, route))).not.toThrow();
    });

    it('refuses a route transaction that is not a call or a payment from the wallet', () => {
        const unread = [payload('prebuild', { data })];
        expect(() => verifyPrebuildOperation(tronArgs(unread, unread))).toThrow(/sender/);
        const foreign = [
            payload('prebuild', { data: mainTx({ owner: tronAddressHex(TRON_USDT)! }) })
        ];
        expect(() => verifyPrebuildOperation(tronArgs(foreign, foreign))).toThrow(/sender/);
    });

    it('refuses a transaction that differs by one byte', () => {
        const route = [payload('prebuild', { data })];
        const changed = [payload('prebuild', { data: `${data} ` })];
        expect(() => verifyPrebuildOperation(tronArgs(route, changed))).toThrow(/transaction/);
    });

    const mainRoute = () => [payload('main', { to: TRON_USDT, value: '0', data: 'a9059cbb00' })];
    const mainTx = (fields: Partial<TronTxFields>, rawJson?: unknown, txID?: string) =>
        tronTx(
            {
                owner: tronAddressHex(TRON_SENDER)!,
                target: tronAddressHex(TRON_USDT)!,
                callData: 'a9059cbb00',
                ...fields
            },
            rawJson,
            txID
        );

    it('accepts the transaction that makes the main call', () => {
        const returned = [payload('prebuild', { data: mainTx({}) })];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).not.toThrow();
    });

    it('refuses a transaction that calls another contract', () => {
        const returned = [
            payload('prebuild', { data: mainTx({ target: tronAddressHex(TRON_SENDER)! }) })
        ];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).toThrow(/call/);
    });

    it('refuses signed bytes that differ from the JSON that shows the main call', () => {
        const shown = JSON.parse(mainTx({}));
        const signed = mainTx({ callData: 'a9059cbbff' }, shown.raw_data);
        const returned = [payload('prebuild', { data: signed })];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).toThrow(/call/);
    });

    it('refuses a txID that is not the hash of the signed bytes', () => {
        const returned = [payload('prebuild', { data: mainTx({}, undefined, '00'.repeat(32)) })];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).toThrow(/sender/);
    });

    it('refuses a fee limit above the default cap', () => {
        const returned = [payload('prebuild', { data: mainTx({ feeLimit: 150_000_001 }) })];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).toThrow(/fee limit/);
    });

    it('holds the fee limit to the cap of the priced coin fee', () => {
        const args = (feeLimit: number) => ({
            ...tronArgs(mainRoute(), [payload('prebuild', { data: mainTx({ feeLimit }) })]),
            tronFeeCap: 26_000_000n
        });
        expect(() => verifyPrebuildOperation(args(26_000_000))).not.toThrow();
        expect(() => verifyPrebuildOperation(args(26_000_001))).toThrow(/fee limit/);
    });

    it('does not let the fee limit of the route raise the cap', () => {
        const route = [
            payload('main', {
                to: TRON_USDT,
                value: '0',
                data: 'a9059cbb00',
                fee_limit: '15000000000'
            })
        ];
        const args = (feeLimit: number) =>
            tronArgs(route, [payload('prebuild', { data: mainTx({ feeLimit }) })]);
        expect(() => verifyPrebuildOperation(args(150_000_000))).not.toThrow();
        expect(() => verifyPrebuildOperation(args(150_000_001))).toThrow(/fee limit/);
    });

    it('holds the fee limits of all the transactions together to the cap', () => {
        const route = [...mainRoute(), ...mainRoute().map(p => ({ ...p, id: 'p2' }))];
        const args = (feeLimit: number) => ({
            ...tronArgs(route, [
                payload('prebuild', { data: mainTx({ feeLimit }) }),
                payload('prebuild', { data: mainTx({ feeLimit }) }, 'p2')
            ]),
            tronFeeCap: 26_000_000n
        });
        expect(() => verifyPrebuildOperation(args(13_000_000))).not.toThrow();
        expect(() => verifyPrebuildOperation(args(13_000_001))).toThrow(/fee limit/);
    });

    it('holds the fee limit of the route transaction to the cap', () => {
        const route = [payload('prebuild', { data: mainTx({ feeLimit: 300_000_000 }) })];
        expect(() => verifyPrebuildOperation(tronArgs(route, route))).toThrow(/fee limit/);
        expect(() =>
            verifyPrebuildOperation({ ...tronArgs(route, route), tronFeeCap: 300_000_000n })
        ).not.toThrow();
        expect(() =>
            verifyPrebuildOperation({ ...tronArgs(route, route), tronFeeCap: 299_999_999n })
        ).toThrow(/fee limit/);
    });

    it('refuses a transaction that stays valid for more than an hour', () => {
        const returned = [payload('prebuild', { data: mainTx({}) })];
        const at = (now: number) => ({ ...tronArgs(mainRoute(), returned), now });
        expect(() => verifyPrebuildOperation(at(1_700_000_000_000 - 3_600_000))).not.toThrow();
        expect(() => verifyPrebuildOperation(at(1_700_000_000_000 - 3_600_001))).toThrow(
            /expiration/
        );
    });

    it('refuses a call that attaches a TRC10 token', () => {
        const returned = [payload('prebuild', { data: mainTx({ tokenValue: 1 }) })];
        expect(() => verifyPrebuildOperation(tronArgs(mainRoute(), returned))).toThrow(/sender/);
    });

    it('refuses an extra payload', () => {
        const route = [payload('prebuild', { data })];
        const returned = [...route, payload('prebuild', { data }, 'p2')];
        expect(() => verifyPrebuildOperation(tronArgs(route, returned))).toThrow(/count/);
    });
});

const WALLET_BYTES = new Uint8Array(32).fill(7);
const RELAYER_BYTES = new Uint8Array(32).fill(9);
const MINT_BYTES = new Uint8Array(32).fill(5);
const SYSTEM = new Uint8Array(32);
const TOKEN_PROGRAM = (() => {
    const hex = decodeBase58('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
        .toString(16)
        .padStart(64, '0');
    return Uint8Array.from(hex.match(/../g)!.map((b: string) => parseInt(b, 16)));
})();

const u64 = (value: bigint) => {
    const out = new Uint8Array(8);
    for (let i = 0; i < 8; i++) out[i] = Number((value >> BigInt(8 * i)) & 0xffn);
    return out;
};

interface SolanaInstructionFields {
    program: number;
    accounts: number[];
    data: Uint8Array;
}

const COMPUTE_BUDGET = (() => {
    const hex = decodeBase58('ComputeBudget111111111111111111111111111111')
        .toString(16)
        .padStart(64, '0');
    return Uint8Array.from(hex.match(/../g)!.map((b: string) => parseInt(b, 16)));
})();
const OTHER_PROGRAM = new Uint8Array(32).fill(3);

const solanaTx = (
    feePayer: Uint8Array,
    instructions: SolanaInstructionFields | SolanaInstructionFields[]
) => {
    const keys = [
        feePayer,
        WALLET_BYTES,
        MINT_BYTES,
        SYSTEM,
        TOKEN_PROGRAM,
        COMPUTE_BUDGET,
        OTHER_PROGRAM
    ];
    const list = Array.isArray(instructions) ? instructions : [instructions];
    const bytes = [
        1,
        ...new Array(64).fill(0),
        2,
        0,
        2,
        keys.length,
        ...keys.flatMap(k => [...k]),
        ...new Array(32).fill(1),
        list.length,
        ...list.flatMap(i => [
            i.program,
            i.accounts.length,
            ...i.accounts,
            i.data.length,
            ...i.data
        ])
    ];
    return Buffer.from(bytes).toString('base64');
};

const walletAddress = encodeBase58(WALLET_BYTES);

const solArgs = (
    data: string,
    sourceIsCoin: boolean,
    spendLimit: bigint,
    sourceMint?: string,
    routeData?: string
) => {
    const route = [payload('prebuild', { data: routeData ?? data })].map(p => ({
        ...p,
        chainId: 'sol/mainnet'
    }));
    return {
        network: 'sol' as const,
        operation: operation(route.map(p => ({ ...p, meta: { data } }))),
        payloads: route,
        sender: walletAddress,
        sourceIsCoin,
        sourceMint,
        spendLimit
    };
};

const transfer = (lamports: bigint) => ({
    program: 3,
    accounts: [1, 2],
    data: Uint8Array.from([2, 0, 0, 0, ...u64(lamports)])
});

describe('verifyPrebuildOperation on Solana', () => {
    it('accepts a relayer-paid transaction that sells exactly the confirmed amount', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(100n));
        expect(() => verifyPrebuildOperation(solArgs(tx, true, 100n))).not.toThrow();
    });

    it('accepts a returned payload with a new id', () => {
        const args = solArgs(solanaTx(RELAYER_BYTES, transfer(100n)), true, 100n);
        args.operation.payloads[0] = { ...args.operation.payloads[0], id: 'relayer-id' };
        expect(() => verifyPrebuildOperation(args)).not.toThrow();
    });

    it('refuses one unit more than the confirmed amount', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(101n));
        expect(() => verifyPrebuildOperation(solArgs(tx, true, 100n))).toThrow(/amount sold/);
    });

    it('refuses a transaction with the wallet as fee payer', () => {
        const tx = solanaTx(WALLET_BYTES, transfer(1n));
        expect(() => verifyPrebuildOperation(solArgs(tx, true, 100n))).toThrow(/pays the network/);
    });

    it('refuses a coin spend when the sold asset is a token', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(1n));
        expect(() => verifyPrebuildOperation(solArgs(tx, false, 100n))).toThrow(/amount sold/);
    });

    const checked = (kind: number, amount: bigint) => ({
        program: 4,
        accounts: [3, 2, 3, 1],
        data: Uint8Array.from([kind, ...u64(amount), 6])
    });

    it('accepts a checked transfer of the sold token', () => {
        const tx = solanaTx(RELAYER_BYTES, checked(12, 100n));
        const args = solArgs(tx, false, 100n, encodeBase58(MINT_BYTES));
        expect(() => verifyPrebuildOperation(args)).not.toThrow();
    });

    it('refuses a transfer or approval of a token that does not name its mint', () => {
        const plain = (kind: number) => ({
            program: 4,
            accounts: [3, 3, 1],
            data: Uint8Array.from([kind, ...u64(1n)])
        });
        for (const kind of [3, 4]) {
            const tx = solanaTx(RELAYER_BYTES, plain(kind));
            const args = solArgs(tx, false, 100n, encodeBase58(MINT_BYTES));
            expect(() => verifyPrebuildOperation(args)).toThrow(/token instruction/);
        }
    });

    it('refuses a checked transfer of another token', () => {
        const tx = solanaTx(RELAYER_BYTES, checked(12, 1n));
        const args = solArgs(tx, false, 100n, encodeBase58(RELAYER_BYTES));
        expect(() => verifyPrebuildOperation(args)).toThrow(/token instruction/);
    });

    describe('against the route transaction', () => {
        const swapCall = (data: number[]) => ({
            program: 6,
            accounts: [1, 2],
            data: Uint8Array.from(data)
        });
        const budget = { program: 5, accounts: [], data: Uint8Array.from([2, 1, 0, 0, 0]) };
        const route = solanaTx(WALLET_BYTES, [transfer(100n), swapCall([1, 2, 3])]);

        it('accepts the route instructions with a relayer compute-budget instruction', () => {
            const tx = solanaTx(RELAYER_BYTES, [budget, transfer(100n), swapCall([1, 2, 3])]);
            expect(() =>
                verifyPrebuildOperation(solArgs(tx, true, 100n, undefined, route))
            ).not.toThrow();
        });

        it('refuses changed data in the route program instruction', () => {
            const tx = solanaTx(RELAYER_BYTES, [transfer(100n), swapCall([9, 9, 9])]);
            expect(() =>
                verifyPrebuildOperation(solArgs(tx, true, 100n, undefined, route))
            ).toThrow(/instruction/);
        });

        it('refuses a route instruction that is gone', () => {
            const tx = solanaTx(RELAYER_BYTES, [transfer(100n)]);
            expect(() =>
                verifyPrebuildOperation(solArgs(tx, true, 100n, undefined, route))
            ).toThrow(/instruction/);
        });

        it('refuses an added durable nonce', () => {
            const nonce = { program: 3, accounts: [2, 0], data: Uint8Array.from([4, 0, 0, 0]) };
            const tx = solanaTx(RELAYER_BYTES, [nonce, transfer(100n), swapCall([1, 2, 3])]);
            expect(() =>
                verifyPrebuildOperation(solArgs(tx, true, 100n, undefined, route))
            ).toThrow(/instruction/);
        });

        it('refuses an added instruction that names the wallet', () => {
            const tx = solanaTx(RELAYER_BYTES, [
                transfer(100n),
                swapCall([1, 2, 3]),
                swapCall([4, 4])
            ]);
            expect(() =>
                verifyPrebuildOperation(solArgs(tx, true, 100n, undefined, route))
            ).toThrow(/instruction/);
        });
    });
});

describe('verifyPrebuildOperation on a Solana coin deposit', () => {
    const depositArgs = (data: string, meta: Record<string, unknown>, spendLimit = 100n) => {
        const route = [{ ...payload('main', meta), chainId: 'sol/mainnet' }];
        return {
            network: 'sol' as const,
            operation: operation([
                { ...route[0], id: 'relayer-id', type: 'prebuild', meta: { data } }
            ]),
            payloads: route,
            sender: walletAddress,
            sourceIsCoin: true,
            spendLimit
        };
    };
    const deposit = { to: encodeBase58(MINT_BYTES), value: '100' };
    const transferTo = (account: number, lamports: bigint) => ({
        ...transfer(lamports),
        accounts: [1, account]
    });

    it('accepts one transfer of the route amount to the route address', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(100n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).not.toThrow();
    });

    it('refuses another recipient', () => {
        const tx = solanaTx(RELAYER_BYTES, transferTo(6, 100n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/deposit/);
    });

    it('refuses another amount', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(99n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/deposit/);
    });

    it('refuses a second transfer of the wallet', () => {
        const tx = solanaTx(RELAYER_BYTES, [transfer(100n), transferTo(6, 1n)]);
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/deposit/);
    });

    it('refuses a transaction with the wallet as fee payer', () => {
        const tx = solanaTx(WALLET_BYTES, transfer(100n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/pays the network/);
    });

    it('refuses a deposit above the confirmed amount', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(100n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit, 99n))).toThrow(/amount sold/);
    });

    it('refuses a transaction without the route memo', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(100n));
        expect(() => verifyPrebuildOperation(depositArgs(tx, { ...deposit, memo: 'm' }))).toThrow(
            /memo/
        );
    });

    it('refuses an instruction of another program, the wallet named or not', () => {
        const other = { program: 6, accounts: [0], data: Uint8Array.from([66]) };
        const tx = solanaTx(RELAYER_BYTES, [other, transfer(100n)]);
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/instruction/);
    });

    it('refuses a durable nonce', () => {
        const nonce = { program: 3, accounts: [2, 0], data: Uint8Array.from([4, 0, 0, 0]) };
        const tx = solanaTx(RELAYER_BYTES, [nonce, transfer(100n)]);
        expect(() => verifyPrebuildOperation(depositArgs(tx, deposit))).toThrow(/instruction/);
    });

    it('refuses a token deposit', () => {
        const tx = solanaTx(RELAYER_BYTES, transfer(100n));
        expect(() =>
            verifyPrebuildOperation(depositArgs(tx, { ...deposit, token: 'mint' }))
        ).toThrow(/type/);
    });
});
