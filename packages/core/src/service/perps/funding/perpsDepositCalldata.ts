import { decodeBase58 } from 'ethers';

import { seeIfValidTronAddress } from '../../../utils/common';
import { PerpsDepositQuotePayload } from './perpsDepositQuote';

export type PerpsDepositCalldataErrorKind =
    | 'missingCall'
    | 'malformedCall'
    | 'notAnApproval'
    | 'approvalTokenMismatch'
    | 'approvalSpenderMismatch'
    | 'approvalAmountMismatch'
    | 'approvalWithoutToken'
    | 'unsafeGatewayCall'
    | 'notABatch'
    /** A batch call that carries coin or calls back into the account. */
    | 'unsafeBatch'
    | 'unsafeKeyRegistration'
    | 'unsafeBridgeTransfer'
    /** A deposit is one payment, behind at most one approval. */
    | 'unexpectedPayloads'
    /** A payment that is not the one shape its chain and provider allow. */
    | 'unexpectedPayment';

export class PerpsDepositCalldataError extends Error {
    constructor(readonly kind: PerpsDepositCalldataErrorKind, detail: string) {
        super(`perps deposit calldata: ${kind} (${detail})`);
        this.name = 'PerpsDepositCalldataError';
    }
}

/** `approve(address,uint256)`. */
const APPROVE_SELECTOR = '095ea7b3';
/** `transfer(address,uint256)`. */
const TRANSFER_SELECTOR = 'a9059cbb';
/** Lighter's Ethereum gateway, `deposit(address,uint16,uint8,uint256)`. */
const DEPOSIT_SELECTOR = '8a857083';
/** ERC-7821 `execute(bytes32,bytes)`. */
const EXECUTE_SELECTOR = 'e9ae5c53';
/**
 * ERC-7821 plain batch: call type `0x01`, the first failure reverts the whole
 * batch, no `opData`. It is the mode the delegate runs only for a call the
 * address makes to itself.
 */
const PLAIN_BATCH_MODE = `01${'0'.repeat(62)}`;

export interface PerpsDepositCall {
    selector: string;
    /** 32-byte words, lowercase hex, without the selector. */
    words: string[];
}

const wordsOf = (hex: string): string[] => hex.match(/.{64}/g) ?? [];

export const depositCallOf = (payload: PerpsDepositQuotePayload): PerpsDepositCall => {
    const data = payload.data?.trim().toLowerCase();
    if (!data?.startsWith('0x')) {
        throw new PerpsDepositCalldataError('missingCall', payload.payloadId);
    }
    const body = data.slice(2);
    if (body.length < 8 || body.length % 2 !== 0 || !/^[0-9a-f]+$/.test(body)) {
        throw new PerpsDepositCalldataError('malformedCall', payload.payloadId);
    }
    const args = body.slice(8);
    // Not every ABI encoding is a whole number of words, so this is not a
    // refusal of the call, only of reading arguments out of it.
    return { selector: body.slice(0, 8), words: args.length % 64 === 0 ? wordsOf(args) : [] };
};

/**
 * An address argument is right-aligned in its word; anything in the padding
 * means the word is not an address, and truncating it would invent one.
 */
export const addressOfWord = (word: string): string | undefined =>
    word.length === 64 && /^0{24}/.test(word) ? `0x${word.slice(24)}` : undefined;

export const uintOfWord = (word: string | undefined): bigint | undefined =>
    word === undefined ? undefined : BigInt(`0x${word}`);

const word = (value: bigint | number): string => value.toString(16).padStart(64, '0');

/** A Tron address in its EVM form, so calldata and base58 spellings compare. */
export const normalizedFundingAddress = (value: string): string => {
    if (value.startsWith('0x') || !seeIfValidTronAddress(value)) return value.toLowerCase();
    // 0x41, the 20-byte address, then a 4-byte checksum.
    return `0x${decodeBase58(value).toString(16).slice(2, 42)}`;
};

/** Answers the amount approved: exactly `amountUnits`, or with `exactAmount` off no more than it. */
export const readDepositApproval = (
    payload: PerpsDepositQuotePayload,
    args: { token: string; spender: string; amountUnits: bigint; exactAmount: boolean }
): bigint => {
    const call = depositCallOf(payload);
    if (call.selector !== APPROVE_SELECTOR || call.words.length !== 2) {
        throw new PerpsDepositCalldataError('notAnApproval', payload.payloadId);
    }
    if (normalizedFundingAddress(payload.to) !== normalizedFundingAddress(args.token)) {
        throw new PerpsDepositCalldataError('approvalTokenMismatch', payload.payloadId);
    }
    const approved = addressOfWord(call.words[0]);
    if (!approved) {
        throw new PerpsDepositCalldataError('malformedCall', payload.payloadId);
    }
    if (approved !== normalizedFundingAddress(args.spender)) {
        throw new PerpsDepositCalldataError('approvalSpenderMismatch', payload.payloadId);
    }
    const amount = uintOfWord(call.words[1])!;
    const fits = args.exactAmount ? amount === args.amountUnits : amount <= args.amountUnits;
    if (amount <= 0n || !fits) {
        throw new PerpsDepositCalldataError('approvalAmountMismatch', payload.payloadId);
    }
    return amount;
};

export const checkGatewayCall = (
    payload: PerpsDepositQuotePayload,
    args: { gateway: string; beneficiary: string; amountUnits: bigint }
): void => {
    const { gateway, beneficiary, amountUnits } = args;
    const call = depositCallOf(payload);
    const safe =
        payload.to.toLowerCase() === gateway.toLowerCase() &&
        call.selector === DEPOSIT_SELECTOR &&
        call.words.length === 4 &&
        addressOfWord(call.words[0]) === beneficiary.toLowerCase() &&
        uintOfWord(call.words[1]) === 3n &&
        uintOfWord(call.words[2]) === 0n &&
        uintOfWord(call.words[3]) === amountUnits;
    if (!safe) throw new PerpsDepositCalldataError('unsafeGatewayCall', payload.payloadId);
};

const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;

/**
 * Lighter's bridge takes the token as one plain transfer of the whole amount.
 * Its deposit address is the destination's own and only the quote names it,
 * so the recipient is read, not matched; it is never the sender, the token or
 * the zero address.
 */
export const checkBridgeTransfer = (
    payload: PerpsDepositQuotePayload,
    args: { token: string; sender: string; amountUnits: bigint }
): void => {
    const call = depositCallOf(payload);
    const token = normalizedFundingAddress(args.token);
    const recipient = call.words.length === 2 ? addressOfWord(call.words[0]) : undefined;
    const safe =
        normalizedFundingAddress(payload.to) === token &&
        payload.valueUnits === 0n &&
        payload.delegation === undefined &&
        call.selector === TRANSFER_SELECTOR &&
        recipient !== undefined &&
        ![normalizedFundingAddress(args.sender), token, ZERO_ADDRESS].includes(recipient) &&
        uintOfWord(call.words[1]) === args.amountUnits;
    if (!safe) throw new PerpsDepositCalldataError('unsafeBridgeTransfer', payload.payloadId);
};

/**
 * The batch's last call when the deposit registers the key: `changePubKey`
 * into the Lighter contract the backend signed, with exactly the key asked
 * for, which the account makes as its owner.
 */
export const checkKeyRegistrationCall = (
    payload: PerpsDepositQuotePayload,
    args: { contract: string; calldata: string }
): void => {
    if (
        payload.to.toLowerCase() !== args.contract.toLowerCase() ||
        payload.data?.toLowerCase() !== args.calldata
    ) {
        throw new PerpsDepositCalldataError('unsafeKeyRegistration', payload.payloadId);
    }
};

interface BatchCall {
    to: string;
    value: bigint;
    /** Lowercase hex, without `0x`. */
    data: string;
}

/**
 * Follows the offsets as an ABI decoder does, bounds-checked;
 * `executeWords` then says whether they were the canonical ones.
 */
const batchCalls = (words: string[]): BatchCall[] | undefined => {
    const int = (index: number): number | undefined => {
        const value = uintOfWord(words[index]);
        return value === undefined || value > BigInt(words.length * 32) ? undefined : Number(value);
    };
    const wordIndex = (offset: number | undefined, base: number): number | undefined =>
        offset !== undefined && offset % 32 === 0 ? base + offset / 32 : undefined;

    // execute(mode, executionData) → abi.encode(Call[]): the array, its
    // count, one offset per call, and each call as (address, uint256, bytes).
    const bytesAt = wordIndex(int(1), 0);
    if (bytesAt === undefined) return undefined;
    const arrayAt = wordIndex(int(bytesAt + 1), bytesAt + 1);
    if (arrayAt === undefined) return undefined;
    const count = int(arrayAt);
    if (count === undefined) return undefined;

    const heads = arrayAt + 1;
    const calls: BatchCall[] = [];
    for (let index = 0; index < count; index++) {
        const tupleAt = wordIndex(int(heads + index), heads);
        if (tupleAt === undefined || tupleAt + 1 >= words.length) return undefined;
        const to = addressOfWord(words[tupleAt]);
        const value = uintOfWord(words[tupleAt + 1]);
        const dataAt = wordIndex(int(tupleAt + 2), tupleAt);
        const length = dataAt === undefined ? undefined : int(dataAt);
        if (!to || value === undefined || dataAt === undefined || length === undefined) {
            return undefined;
        }
        const dataWords = Math.ceil(length / 32);
        if (words.length < dataAt + 1 + dataWords) return undefined;
        const data = words.slice(dataAt + 1, dataAt + 1 + dataWords).join('');
        calls.push({ to, value, data: data.slice(0, length * 2) });
    }
    return calls;
};

const executeWords = (calls: BatchCall[]): string[] => {
    const tails = calls.map(call => [
        `${'0'.repeat(24)}${call.to.slice(2)}`,
        word(call.value),
        word(0x60),
        word(call.data.length / 2),
        ...wordsOf(call.data.padEnd(Math.ceil(call.data.length / 64) * 64, '0'))
    ]);
    const offsets: string[] = [];
    let offset = calls.length * 32;
    for (const tail of tails) {
        offsets.push(word(offset));
        offset += tail.length * 32;
    }
    const executionData = [word(0x20), word(calls.length), ...offsets, ...tails.flat()];
    return [PLAIN_BATCH_MODE, word(0x40), word(executionData.length * 32), ...executionData];
};

/**
 * The calls of a plain batch, each as a payload of its own, so the checks
 * that read a separate approval and payment read them here too. A batch runs
 * as the account and pays from its balance directly: a call carrying coin, or
 * calling back into the account and so past these checks, is refused. So is
 * any encoding but the canonical one, which the contract could read
 * differently from this reader.
 */
export const readDepositBatch = (payload: PerpsDepositQuotePayload): PerpsDepositQuotePayload[] => {
    const call = depositCallOf(payload);
    if (call.selector !== EXECUTE_SELECTOR || call.words[0] !== PLAIN_BATCH_MODE) {
        throw new PerpsDepositCalldataError('notABatch', payload.payloadId);
    }
    const calls = batchCalls(call.words);
    if (!calls || executeWords(calls).join('') !== call.words.join('')) {
        throw new PerpsDepositCalldataError('malformedCall', payload.payloadId);
    }
    return calls.map(batched => {
        if (batched.value !== 0n || batched.to === payload.to.toLowerCase()) {
            throw new PerpsDepositCalldataError('unsafeBatch', payload.payloadId);
        }
        return {
            payloadId: payload.payloadId,
            kind: 'main',
            chainId: payload.chainId,
            to: batched.to,
            valueUnits: batched.value,
            data: `0x${batched.data}`
        };
    });
};
