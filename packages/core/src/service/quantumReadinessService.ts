import { Address, beginCell, Cell, toNano } from '@ton/core';

import { loadChainkit } from '../chains/chainkitLoader';
import { APIConfig } from '../entries/apis';
import { Network } from '../entries/network';
import {
    BlockchainApi,
    GetBlockchainAccountTransactionsSortOrderEnum,
    Message,
    MessageMsgTypeEnum
} from '../tonApiV2';

/** ASCII `RSVK`, the opcode of a TEP-911 reserve-keys message. */
export const RESERVE_KEYS_OPCODE = 0x5253564b;
const RESERVE_KEY_RECORD_TAG = 0x02;
const ML_DSA_44_TAG = 0x01;
const SLH_DSA_SHA2_192S_TAG = 0x02;
const PUBLIC_KEY_HASH_BYTES = 64;

/** The value the wallet sends to itself with the record; it comes back with the message. */
export const RESERVE_KEYS_AMOUNT = toNano('0.001');

/** How the wallet's recovery phrase turns into keys: TON-native words or BIP-39. */
export type ReserveKeyScheme = 'ton' | 'bip39';

/** SHA-512 digests of the two reserve public keys, 64 bytes each. */
export interface ReserveKeyCommitments {
    mlDsa44: Buffer;
    slhDsaSha2_192s: Buffer;
}

export const reserveKeysNetworkGlobalId = (network: Network) =>
    network === Network.TESTNET ? -3 : -239;

/**
 * The TEP-911 record body: a root cell of 859 bits with one reference to a
 * 520-bit leaf. Indexers reject any other layout, so the sizes are checked.
 */
export const encodeReserveKeysBody = (
    wallet: Address,
    network: Network,
    commitments: ReserveKeyCommitments
): Cell => {
    if (
        commitments.mlDsa44.length !== PUBLIC_KEY_HASH_BYTES ||
        commitments.slhDsaSha2_192s.length !== PUBLIC_KEY_HASH_BYTES
    ) {
        throw new Error('A reserve key commitment must be 64 bytes');
    }
    if (wallet.workChain !== 0 && wallet.workChain !== -1) {
        throw new Error('A reserve key record needs a standard address');
    }

    const leaf = beginCell()
        .storeUint(SLH_DSA_SHA2_192S_TAG, 8)
        .storeBuffer(commitments.slhDsaSha2_192s)
        .endCell();

    return beginCell()
        .storeUint(RESERVE_KEYS_OPCODE, 32)
        .storeUint(RESERVE_KEY_RECORD_TAG, 8)
        .storeInt(reserveKeysNetworkGlobalId(network), 32)
        .storeAddress(wallet)
        .storeUint(ML_DSA_44_TAG, 8)
        .storeBuffer(commitments.mlDsa44)
        .storeRef(leaf)
        .endCell();
};

/**
 * A record of the real size with zero commitments. Battery prices and
 * checks it like the real one, so the app can ask Battery before it asks
 * for the password and derives the keys.
 */
export const placeholderReserveKeysBody = (wallet: Address, network: Network): Cell =>
    encodeReserveKeysBody(wallet, network, {
        mlDsa44: Buffer.alloc(PUBLIC_KEY_HASH_BYTES),
        slhDsaSha2_192s: Buffer.alloc(PUBLIC_KEY_HASH_BYTES)
    });

/** The key a record is matched by: the hash of its body cell, in hex. */
export const reserveKeysRecordHash = (body: Cell): string => body.hash().toString('hex');

const TRANSACTIONS_PAGE = 100;

const isOwnRecord = (message: Message | undefined, wallet: Address, recordHash: string) => {
    if (
        !message ||
        message.msgType !== MessageMsgTypeEnum.IntMsg ||
        !message.source ||
        !message.rawBody ||
        message.opCode === undefined ||
        parseInt(message.opCode, 16) !== RESERVE_KEYS_OPCODE
    ) {
        return false;
    }
    try {
        return (
            Address.parse(message.source.address).equals(wallet) &&
            reserveKeysRecordHash(Cell.fromBoc(Buffer.from(message.rawBody, 'hex'))[0]) ===
                recordHash
        );
    } catch {
        return false;
    }
};

/**
 * Whether the wallet sent itself this exact record, looking through its
 * newest `pages` pages of transactions. The body holds both commitments, the
 * wallet address and the network, so a matching hash is the wallet's own
 * record (TEP-911 §4). tonapi's `has_pq_keys` is not used: it counts any
 * record the wallet sent itself and does not check the body.
 */
export const findReserveKeysRecord = async (
    api: APIConfig,
    address: string,
    recordHash: string,
    pages: number
): Promise<boolean> => {
    const wallet = Address.parse(address);
    const blockchain = new BlockchainApi(api.tonApiV2);
    let beforeLt: number | undefined;
    for (let page = 0; page < pages; page++) {
        const { transactions } = await blockchain.getBlockchainAccountTransactions({
            accountId: wallet.toRawString(),
            limit: TRANSACTIONS_PAGE,
            sortOrder: GetBlockchainAccountTransactionsSortOrderEnum.Desc,
            beforeLt
        });
        if (transactions.some(tx => isOwnRecord(tx.inMsg, wallet, recordHash))) {
            return true;
        }
        if (transactions.length < TRANSACTIONS_PAGE) {
            return false;
        }
        beforeLt = transactions[transactions.length - 1].lt;
    }
    return false;
};

/**
 * Battery relays in seconds and tonapi indexes in seconds more: a record not
 * indexed by then counts as failed, and the wallet may send it again. One
 * that lands later is found on chain before the next send.
 */
export const RESERVE_KEYS_SENT_WINDOW_MS = 60 * 1000;

/** HTTP status of Battery's answer to a message it already took. */
const HTTP_DUPLICATE = 406;
const HTTP_REQUEST_TIMEOUT = 408;

/**
 * Whether a failed send may still have put the message on the network. A 4xx
 * other than a duplicate or a timeout is a refusal and relays nothing; a 5xx, a timeout or
 * a lost reply cannot say.
 */
export const mayHaveBeenSent = (status: number | undefined): boolean =>
    status === undefined ||
    status < 400 ||
    status >= 500 ||
    status === HTTP_DUPLICATE ||
    status === HTTP_REQUEST_TIMEOUT;

/**
 * The TEP-911 record body of the wallet's own phrase, built by chainkit. A
 * BIP-39 phrase commits to the keys of account 0: the TON key of a
 * multichain wallet is `m/44'/607'/0'`.
 */
export const deriveReserveKeysBody = async (
    mnemonic: string[],
    scheme: ReserveKeyScheme,
    wallet: Address,
    network: Network
): Promise<Cell> => {
    const { ReserveKeys, ReserveKeyScheme } = await loadChainkit();
    const commitments = await ReserveKeys.Companion.commitments(
        mnemonic.join(' '),
        scheme === 'ton' ? ReserveKeyScheme.Ton : ReserveKeyScheme.Bip39,
        0
    );
    // The user-friendly form carries the testnet flag that chainkit checks
    // against the network id; a raw address would not be checked.
    const { boc } = ReserveKeys.Companion.body(
        commitments,
        wallet.toString({
            urlSafe: true,
            bounceable: false,
            testOnly: network === Network.TESTNET
        }),
        reserveKeysNetworkGlobalId(network)
    );
    return Cell.fromBase64(boc);
};
