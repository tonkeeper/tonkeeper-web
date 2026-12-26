import { sha256 } from '@noble/hashes/sha256';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils';

const tag = sha256(utf8ToBytes('BIP0322-signed-message'));

export const bitcoinMessageHash = (message: string): Uint8Array =>
    sha256(concatBytes(tag, tag, utf8ToBytes(message)));

const hash256 = (bytes: Uint8Array): Uint8Array =>
    sha256(sha256(bytes));

export const bitcoinVirtualTransactions = (
    message: string,
    publicKeyHash: Uint8Array
) => {
    if (publicKeyHash.length !== 20) {
        throw new Error('Invalid P2WPKH hash');
    }

    const zero4 = new Uint8Array(4);
    const zero8 = new Uint8Array(8);

    const toSpend = concatBytes(
        zero4,
        Uint8Array.of(1),
        new Uint8Array(32),
        Uint8Array.of(255, 255, 255, 255),
        Uint8Array.of(34, 0, 32),
        bitcoinMessageHash(message),
        zero4,
        Uint8Array.of(1),
        zero8,
        Uint8Array.of(22, 0, 20),
        publicKeyHash,
        zero4
    );

    const toSign = concatBytes(
        zero4,
        Uint8Array.of(1),
        hash256(toSpend),
        zero4,
        Uint8Array.of(0),
        zero4,
        Uint8Array.of(1),
        zero8,
        Uint8Array.of(1, 0x6a),
        zero4
    );

    return {
        toSpendTxid: hash256(toSpend).reverse(),
        toSignTxid: hash256(toSign).reverse()
    };
};

import { secp256k1 } from '@noble/curves/secp256k1';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { bytesToHex } from '@noble/hashes/utils';

export const bitcoinSigningDigest = (
    message: string,
    publicKeyHash: Uint8Array
): Uint8Array => {
    const { toSpendTxid } = bitcoinVirtualTransactions(
        message, publicKeyHash
    );

    const zero4 = new Uint8Array(4);
    const zero8 = new Uint8Array(8);

    const outpoint = concatBytes(
        toSpendTxid.slice().reverse(),
        zero4
    );

    return hash256(concatBytes(
        zero4,
        hash256(outpoint),
        hash256(zero4),
        outpoint,
        Uint8Array.of(25, 0x76, 0xa9, 20),
        publicKeyHash,
        Uint8Array.of(0x88, 0xac),
        zero8,
        zero4,
        hash256(concatBytes(zero8, Uint8Array.of(1, 0x6a))),
        zero4,
        Uint8Array.of(1, 0, 0, 0)
    ));
};

export const signBitcoinSimpleWitness = (
    message: string,
    publicKeyHash: Uint8Array,
    privateKey: Uint8Array
): Uint8Array => {
    const publicKey = secp256k1.getPublicKey(privateKey, true);
    const actualHash = ripemd160(sha256(publicKey));

    if (bytesToHex(actualHash) !== bytesToHex(publicKeyHash)) {
        throw new Error('Bitcoin address does not match signing key');
    }

    const signature = secp256k1.sign(
        bitcoinSigningDigest(message, publicKeyHash),
        privateKey,
        { lowS: true, prehash: false }
    );

    const der = signature.toDERRawBytes();
    const signed = concatBytes(der, Uint8Array.of(1));

    return concatBytes(
        Uint8Array.of(2, signed.length),
        signed,
        Uint8Array.of(publicKey.length),
        publicKey
    );
};
