import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { decodeBase58 } from 'ethers';
import type { GaslessV2Operation, GaslessV2Payload } from '../../batteryApi';
import { EvmGaslessError } from './evmGaslessRelayer';

export type PrebuildNetwork = 'tron' | 'sol';

const mismatch = (what: string) =>
    new EvmGaslessError(
        'rejected',
        `The relayer's operation does not match the confirmed swap: ${what}`
    );

const lower = (value: unknown): string => String(value ?? '').toLowerCase();

const wireAmount = (value: unknown): bigint => {
    if (value === undefined || value === null || value === '') return 0n;
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
        return BigInt(value);
    }
    if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
    throw mismatch('amount');
};

const TRON_ADDRESS_BYTES = 21;
const TRON_CHECKSUM_BYTES = 4;

/** A base58 TRON address as the lowercase hex the node spells it: the 0x41 prefix and 20 bytes. */
export const tronAddressHex = (base58: string): string | undefined => {
    try {
        const hex = decodeBase58(base58)
            .toString(16)
            .padStart((TRON_ADDRESS_BYTES + TRON_CHECKSUM_BYTES) * 2, '0');
        if (hex.length !== (TRON_ADDRESS_BYTES + TRON_CHECKSUM_BYTES) * 2) return undefined;
        const address = hex.slice(0, TRON_ADDRESS_BYTES * 2);
        return address.startsWith('41') ? address : undefined;
    } catch {
        return undefined;
    }
};

interface ProtoField {
    field: number;
    varint?: bigint;
    bytes?: Uint8Array;
}

/** The fields of one protobuf message; a wire type a TRON transaction never uses is refused. */
const protoFields = (bytes: Uint8Array): ProtoField[] => {
    const fields: ProtoField[] = [];
    let at = 0;
    const varint = (): bigint => {
        let value = 0n;
        for (let shift = 0n; shift < 70n; shift += 7n) {
            if (at >= bytes.length) throw mismatch('transaction encoding');
            const next = bytes[at++];
            value |= BigInt(next & 0x7f) << shift;
            if (!(next & 0x80)) return value;
        }
        throw mismatch('transaction encoding');
    };
    while (at < bytes.length) {
        const tag = varint();
        const field = Number(tag >> 3n);
        const wire = Number(tag & 7n);
        if (wire === 0) fields.push({ field, varint: varint() });
        else if (wire === 2) {
            const length = Number(varint());
            if (at + length > bytes.length) throw mismatch('transaction encoding');
            fields.push({ field, bytes: bytes.slice(at, at + length) });
            at += length;
        } else throw mismatch('transaction encoding');
    }
    return fields;
};

const protoField = (fields: ProtoField[], field: number): ProtoField | undefined => {
    const found = fields.filter(f => f.field === field);
    if (found.length > 1) throw mismatch('transaction encoding');
    return found[0];
};

const protoVarint = (fields: ProtoField[], field: number): bigint =>
    protoField(fields, field)?.varint ?? 0n;

const protoHex = (fields: ProtoField[], field: number): string =>
    bytesToHex(protoField(fields, field)?.bytes ?? new Uint8Array());

const TRON_TRANSFER_CONTRACT = 1n;
const TRON_TRIGGER_SMART_CONTRACT = 31n;
const TRON_TRANSFER_URL = 'type.googleapis.com/protocol.TransferContract';
const TRON_TRIGGER_URL = 'type.googleapis.com/protocol.TriggerSmartContract';
/**
 * 150 TRX in sun: the most the transactions of a relayed swap may let the wallet burn in total
 * when the coin fee of the swap is not known. The wallet owns the transaction, so energy the relayer does not
 * supply burns the wallet's TRX up to the transaction's fee limit.
 */
const TRON_DEFAULT_FEE_LIMIT = 150_000_000n;
/** A relayed TRON transaction must expire soon: the relayer cannot hold a signed swap for a day. */
const TRON_MAX_LIFETIME_MS = 60 * 60 * 1000;

interface TronCall {
    kind: 'call' | 'transfer';
    owner: string;
    target: string;
    value: bigint;
    callData: string;
    feeLimit: bigint;
    /** When the transaction stops being valid, in milliseconds. */
    expiration: bigint;
}

/**
 * The call a TRON transaction makes, read from `raw_data_hex`: the bytes that are signed. The JSON
 * `raw_data` next to it is not trusted; `txID` must be the hash of those bytes.
 */
const tronCallOf = (data: unknown): TronCall | undefined => {
    if (typeof data !== 'string') return undefined;
    try {
        const tx = JSON.parse(data) as { raw_data_hex?: unknown; txID?: unknown };
        if (typeof tx.raw_data_hex !== 'string' || !/^([0-9a-f]{2})+$/i.test(tx.raw_data_hex)) {
            return undefined;
        }
        const raw = hexToBytes(tx.raw_data_hex);
        if (lower(tx.txID) !== bytesToHex(sha256(raw))) return undefined;
        const root = protoFields(raw);
        const contracts = root.filter(f => f.field === 11);
        if (contracts.length !== 1 || !contracts[0].bytes) return undefined;
        const contract = protoFields(contracts[0].bytes);
        const any = protoField(contract, 2)?.bytes;
        if (!any) return undefined;
        const anyFields = protoFields(any);
        const url = new TextDecoder().decode(protoField(anyFields, 1)?.bytes ?? new Uint8Array());
        const body = protoFields(protoField(anyFields, 2)?.bytes ?? new Uint8Array());
        const type = protoVarint(contract, 1);
        const feeLimit = protoVarint(root, 18);
        const expiration = protoVarint(root, 8);
        if (type === TRON_TRIGGER_SMART_CONTRACT && url === TRON_TRIGGER_URL) {
            if (protoVarint(body, 5) !== 0n || protoField(body, 6)) return undefined;
            return {
                kind: 'call',
                owner: protoHex(body, 1),
                target: protoHex(body, 2),
                value: protoVarint(body, 3),
                callData: protoHex(body, 4),
                feeLimit,
                expiration
            };
        }
        if (type === TRON_TRANSFER_CONTRACT && url === TRON_TRANSFER_URL) {
            return {
                kind: 'transfer',
                owner: protoHex(body, 1),
                target: protoHex(body, 2),
                value: protoVarint(body, 3),
                callData: '',
                feeLimit,
                expiration
            };
        }
        return undefined;
    } catch {
        return undefined;
    }
};

/**
 * A TRON payload the route confirmed, against the one the relayer returned. A prebuilt route
 * comes back byte for byte, and is one contract call or payment from the sender. A main call comes back as the one contract call that makes it:
 * the sender's, to the route's contract, with the route's calldata and value, read from the
 * signed bytes. Its fee limit stays within the route's when the route sets one, and it expires
 * within the hour. The answer is the fee limit of a transaction the relayer built (`open`) and
 * the one the route's own transaction carries (`routeOwn`), for the caller to hold the
 * operation's total to the fee the user saw: a route's `fee_limit` field does not raise that.
 */
const verifyTronPayload = (
    route: GaslessV2Payload,
    returned: GaslessV2Payload,
    sender: string,
    now: number
): { open: bigint; routeOwn: bigint } => {
    if (returned.type !== 'prebuild') throw mismatch(`payload ${route.id} type`);
    if (route.type === 'prebuild') {
        if (typeof route.meta.data !== 'string' || returned.meta.data !== route.meta.data) {
            throw mismatch(`payload ${route.id} transaction`);
        }
        // The route's transaction is signed as it stands, so it has to be what a swap is made
        // of: one contract call or payment from the wallet, not a change to the account itself.
        const own = tronCallOf(route.meta.data);
        if (!own || own.owner !== tronAddressHex(sender)) {
            throw mismatch(`payload ${route.id} sender`);
        }
        return { open: 0n, routeOwn: own.feeLimit };
    }
    const call = tronCallOf(returned.meta.data);
    if (!call || call.owner !== tronAddressHex(sender)) {
        throw mismatch(`payload ${route.id} sender`);
    }
    const to = tronAddressHex(String(route.meta.to ?? ''));
    const callData = lower(route.meta.data).replace(/^0x/, '');
    const routeLimit =
        route.meta.fee_limit === undefined ? undefined : wireAmount(route.meta.fee_limit);
    if (
        !to ||
        call.target !== to ||
        call.value !== wireAmount(route.meta.value) ||
        call.callData !== callData ||
        call.kind !== (callData ? 'call' : 'transfer') ||
        (routeLimit !== undefined && call.feeLimit > routeLimit)
    ) {
        throw mismatch(`payload ${route.id} ${callData ? 'call' : 'transfer'}`);
    }
    if (call.expiration > BigInt(now + TRON_MAX_LIFETIME_MS)) {
        throw mismatch(`payload ${route.id} expiration`);
    }
    return { open: call.feeLimit, routeOwn: 0n };
};

const SYSTEM_PROGRAM = 0n;
const TOKEN_PROGRAMS = [
    decodeBase58('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
    decodeBase58('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
];
const ASSOCIATED_TOKEN_PROGRAM = decodeBase58('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

interface SolanaInstruction {
    program: bigint;
    accounts: bigint[];
    data: Uint8Array;
}

interface SolanaTransaction {
    keys: bigint[];
    requiredSignatures: number;
    instructions: SolanaInstruction[];
    /** Address table lookups of a v0 transaction, as hex; empty for a legacy one. */
    lookups: string;
}

const bytesOf = (base64: string): Uint8Array => {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw mismatch('transaction encoding');
    return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
};

const bigintOf = (bytes: Uint8Array): bigint =>
    bytes.reduce((sum, byte) => (sum << 8n) | BigInt(byte), 0n);

/** The accounts and instructions of a Solana transaction, read from its wire form. */
export const parseSolanaTransaction = (base64: string): SolanaTransaction => {
    const bytes = bytesOf(base64);
    let offset = 0;
    const byte = () => {
        if (offset >= bytes.length) throw mismatch('transaction length');
        return bytes[offset++];
    };
    const take = (length: number) => {
        if (offset + length > bytes.length) throw mismatch('transaction length');
        const slice = bytes.slice(offset, offset + length);
        offset += length;
        return slice;
    };
    const shortVec = () => {
        let value = 0;
        for (let shift = 0; shift < 21; shift += 7) {
            const next = byte();
            value |= (next & 0x7f) << shift;
            if (!(next & 0x80)) return value;
        }
        throw mismatch('transaction length');
    };

    take(shortVec() * 64);
    let first = byte();
    if (first & 0x80) first = byte();
    const requiredSignatures = first;
    take(2);
    const keys = Array.from({ length: shortVec() }, () => bigintOf(take(32)));
    take(32);
    const instructions = Array.from({ length: shortVec() }, () => {
        const program = byte();
        const accounts = Array.from({ length: shortVec() }, () => byte());
        const data = take(shortVec());
        if (program >= keys.length) throw mismatch('instruction program');
        return {
            program: keys[program],
            // An account beyond the static keys is a lookup-table one; it is never the wallet's.
            // It is numbered from the end of the static keys, so it compares across transactions.
            accounts: accounts.map(i =>
                i < keys.length ? keys[i] : -BigInt(i - keys.length) - 1n
            ),
            data
        };
    });
    return { keys, requiredSignatures, instructions, lookups: bytesToHex(bytes.slice(offset)) };
};

const u64At = (data: Uint8Array, at: number): bigint => {
    if (data.length < at + 8) throw mismatch('instruction data');
    let value = 0n;
    for (let i = 7; i >= 0; i--) value = (value << 8n) | BigInt(data[at + i]);
    return value;
};

const TOKEN_SPEND = new Map<number, { amountAt: number; owner: number; mint?: number }>([
    [3, { amountAt: 1, owner: 2 }],
    [4, { amountAt: 1, owner: 2 }],
    [12, { amountAt: 1, owner: 3, mint: 1 }],
    [13, { amountAt: 1, owner: 3, mint: 1 }]
]);
/** Token-2022 TransferCheckedWithFee: the instruction 26 with the sub-instruction 1. */
const TRANSFER_CHECKED_WITH_FEE = 26;
const TOKEN_OWNER_ONLY = new Map<number, number>([
    [6, 1],
    [8, 2],
    [9, 2],
    [15, 2]
]);

/**
 * What the wallet itself moves in a Solana transaction: the coin it sends and the token amount it
 * transfers or approves. A direct move of anything else, or by another route than these, is not
 * counted: it is refused.
 */
export const solanaWalletSpend = (
    transaction: SolanaTransaction,
    wallet: bigint,
    mint?: bigint
): { lamports: bigint; tokens: bigint } => {
    let lamports = 0n;
    let tokens = 0n;
    for (const { program, accounts, data } of transaction.instructions) {
        if (program === SYSTEM_PROGRAM) {
            if (!accounts.includes(wallet)) continue;
            const kind = data.length >= 4 ? data[0] | (data[1] << 8) | (data[2] << 16) : -1;
            if (accounts[0] !== wallet || (kind !== 2 && kind !== 0)) {
                throw mismatch('system instruction');
            }
            lamports += u64At(data, 4);
        } else if (TOKEN_PROGRAMS.includes(program)) {
            const kind = data[0];
            const spend =
                kind === TRANSFER_CHECKED_WITH_FEE && data[1] === 1
                    ? { amountAt: 2, owner: 3, mint: 1 }
                    : TOKEN_SPEND.get(kind);
            if (spend && accounts[spend.owner] === wallet) {
                // Only a checked instruction names its mint. A plain transfer or approval could
                // move any token the wallet holds, so the sold token moves by a checked one.
                if (
                    mint !== undefined &&
                    (spend.mint === undefined || accounts[spend.mint] !== mint)
                ) {
                    throw mismatch('token instruction');
                }
                tokens += u64At(data, spend.amountAt);
            } else if (accounts[TOKEN_OWNER_ONLY.get(kind) ?? -1] === wallet) {
                throw mismatch('token instruction');
            }
        } else if (program === ASSOCIATED_TOKEN_PROGRAM && accounts[0] === wallet) {
            throw mismatch('the wallet funds an account');
        }
    }
    return { lamports, tokens };
};

const COMPUTE_BUDGET_PROGRAM = decodeBase58('ComputeBudget111111111111111111111111111111');

/** The System instruction that makes a transaction valid after its blockhash would expire. */
const ADVANCE_NONCE = 4;
const isAdvanceNonce = ({ program, data }: SolanaInstruction) =>
    program === SYSTEM_PROGRAM &&
    data.length >= 4 &&
    data[0] === ADVANCE_NONCE &&
    !data[1] &&
    !data[2] &&
    !data[3];

const sameInstruction = (a: SolanaInstruction, b: SolanaInstruction) =>
    a.program === b.program &&
    a.accounts.length === b.accounts.length &&
    a.accounts.every((account, i) => account === b.accounts[i]) &&
    bytesToHex(a.data) === bytesToHex(b.data);

/**
 * The relayer's transaction holds every instruction of the route's transaction unchanged and in
 * order. Besides them it may add compute-budget instructions and instructions that do not name the
 * wallet. The fee payer and the blockhash are the relayer's to set, but not a durable nonce, which
 * would let the signed transaction be sent after the quote.
 */
const requireRouteInstructions = (
    route: SolanaTransaction,
    returned: SolanaTransaction,
    wallet: bigint
) => {
    let next = 0;
    for (const instruction of returned.instructions) {
        const expected = route.instructions[next];
        if (expected && sameInstruction(instruction, expected)) next++;
        else if (
            (instruction.program !== COMPUTE_BUDGET_PROGRAM &&
                instruction.accounts.includes(wallet)) ||
            isAdvanceNonce(instruction)
        ) {
            throw mismatch('instruction');
        }
    }
    if (next !== route.instructions.length) throw mismatch('instruction');
    const usesLookups = route.instructions.some(i => i.accounts.some(a => a < 0n));
    if (usesLookups && route.lookups !== returned.lookups) throw mismatch('address lookups');
};

/**
 * A Solana payload the relayer returned: the relayer, not the wallet, pays the network; the wallet
 * signs it; it carries the route's own instructions; and what the wallet moves directly in it stays
 * within the confirmed amount of the sold asset.
 */
const verifySolanaPayload = (
    route: GaslessV2Payload,
    returned: GaslessV2Payload,
    args: { sender: string; sourceIsCoin: boolean; sourceMint?: string }
): { sold: bigint; other: bigint } => {
    if (
        returned.type !== 'prebuild' ||
        typeof returned.meta.data !== 'string' ||
        route.type !== 'prebuild' ||
        typeof route.meta.data !== 'string'
    ) {
        throw mismatch(`payload ${returned.id} type`);
    }
    const wallet = decodeBase58(args.sender);
    const transaction = parseSolanaTransaction(returned.meta.data);
    requireRouteInstructions(parseSolanaTransaction(route.meta.data), transaction, wallet);
    if (transaction.keys[0] === wallet) throw mismatch('the wallet pays the network');
    const signers = transaction.keys.slice(0, transaction.requiredSignatures);
    if (!signers.includes(wallet)) throw mismatch('the wallet does not sign');
    const spent = solanaWalletSpend(
        transaction,
        wallet,
        args.sourceMint ? decodeBase58(args.sourceMint) : undefined
    );
    return args.sourceIsCoin
        ? { sold: spent.lamports, other: spent.tokens }
        : { sold: spent.tokens, other: spent.lamports };
};

const MEMO_PROGRAM = decodeBase58('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const DEPOSIT_META_KEYS = ['to', 'value', 'memo'];

/**
 * The deposit a Solana route asks for instead of a transaction of its own: `value` of the coin to
 * `to`, with the route's memo when it has one. `undefined` for anything else, a token deposit
 * included: its destination is a token account, which this check does not derive.
 */
export const solanaCoinDepositOf = (
    route: GaslessV2Payload
): { to: bigint; value: bigint; memo?: string } | undefined => {
    const { to, value, memo } = route.meta;
    if (
        route.type !== 'main' ||
        Object.keys(route.meta).some(key => !DEPOSIT_META_KEYS.includes(key)) ||
        typeof to !== 'string' ||
        !(
            (typeof value === 'string' && /^\d+$/.test(value)) ||
            (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
        ) ||
        (memo !== undefined && typeof memo !== 'string')
    ) {
        return undefined;
    }
    try {
        return { to: decodeBase58(to), value: BigInt(value), memo: memo || undefined };
    } catch {
        return undefined;
    }
};

/**
 * The transaction the relayer built for a route's coin deposit: the relayer pays the network, the
 * wallet signs, and the only thing the wallet does in it is one transfer of exactly the route's
 * amount to the route's address. The route's memo is written as given; no other memo is.
 * Besides these the transaction holds only compute-budget instructions and System instructions
 * of the relayer's own accounts: an instruction of any other program is refused, and so is a
 * durable nonce, which would let the transaction be sent after the quote.
 */
const verifySolanaDeposit = (
    route: GaslessV2Payload,
    returned: GaslessV2Payload,
    args: { sender: string; sourceIsCoin: boolean }
): { sold: bigint; other: bigint } => {
    const deposit = solanaCoinDepositOf(route);
    if (
        !deposit ||
        !args.sourceIsCoin ||
        returned.type !== 'prebuild' ||
        typeof returned.meta.data !== 'string'
    ) {
        throw mismatch(`payload ${route.id} type`);
    }
    const wallet = decodeBase58(args.sender);
    const transaction = parseSolanaTransaction(returned.meta.data);
    if (transaction.keys[0] === wallet) throw mismatch('the wallet pays the network');
    const signers = transaction.keys.slice(0, transaction.requiredSignatures);
    if (!signers.includes(wallet)) throw mismatch('the wallet does not sign');
    let transfers = 0;
    let memoWritten = false;
    for (const { program, accounts, data } of transaction.instructions) {
        if (program === COMPUTE_BUDGET_PROGRAM) continue;
        if (program === MEMO_PROGRAM) {
            if (deposit.memo === undefined || new TextDecoder().decode(data) !== deposit.memo) {
                throw mismatch('memo');
            }
            memoWritten = true;
        } else if (program === SYSTEM_PROGRAM && accounts.includes(wallet)) {
            const isTransfer =
                data.length === 12 && data[0] === 2 && !data[1] && !data[2] && !data[3];
            if (
                !isTransfer ||
                accounts.length !== 2 ||
                accounts[0] !== wallet ||
                accounts[1] !== deposit.to ||
                u64At(data, 4) !== deposit.value
            ) {
                throw mismatch('deposit');
            }
            transfers++;
        } else if (program !== SYSTEM_PROGRAM || isAdvanceNonce({ program, accounts, data })) {
            throw mismatch('instruction');
        }
    }
    if (transfers !== 1) throw mismatch('deposit');
    if (deposit.memo !== undefined && !memoWritten) throw mismatch('memo');
    return { sold: deposit.value, other: 0n };
};

/**
 * Refuses an operation the wallet would sign for more than the user confirmed. The relayer's
 * answer is not trusted: it must hold exactly the route's payloads, in order, each the confirmed
 * one (TRON) or one the relayer pays for and the wallet spends no more in than confirmed (Solana). For
 * a Solana route that asks for a coin deposit, the relayer's transaction is that deposit alone.
 */
export const verifyPrebuildOperation = (args: {
    network: PrebuildNetwork;
    operation: GaslessV2Operation;
    /** The route's payloads, as sent to the relayer. */
    payloads: GaslessV2Payload[];
    sender: string;
    sourceIsCoin: boolean;
    /** The mint of the sold token on Solana. */
    sourceMint?: string;
    spendLimit: bigint;
    /** TRON: the most the fee limits of the operation's transactions may be in total, in sun. */
    tronFeeCap?: bigint;
    now?: number;
}): void => {
    const { operation, payloads } = args;
    const now = args.now ?? Date.now();
    let openFee = 0n;
    let routeFee = 0n;
    if (operation.payloads.length !== payloads.length) throw mismatch('payload count');
    let sold = 0n;
    let other = 0n;
    payloads.forEach((route, i) => {
        const returned = operation.payloads[i];
        // The relayer can give a payload a new id in its answer, so a payload is matched by its
        // position and its content, not by its id.
        if (returned.chainId !== route.chainId || returned.version !== route.version) {
            throw mismatch(`payload ${route.id}`);
        }
        if (args.network === 'tron') {
            const fee = verifyTronPayload(route, returned, args.sender, now);
            openFee += fee.open;
            routeFee += fee.routeOwn;
        } else {
            const spent =
                route.type === 'main'
                    ? verifySolanaDeposit(route, returned, args)
                    : verifySolanaPayload(route, returned, args);
            sold += spent.sold;
            other += spent.other;
        }
    });
    if (args.network === 'sol' && (other !== 0n || sold > args.spendLimit)) {
        throw mismatch('the amount sold');
    }
    if (openFee + routeFee > (args.tronFeeCap ?? TRON_DEFAULT_FEE_LIMIT)) {
        throw mismatch('the fee limit');
    }
};
