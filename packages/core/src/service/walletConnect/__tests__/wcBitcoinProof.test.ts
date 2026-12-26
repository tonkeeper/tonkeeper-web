import { describe, expect, it } from 'vitest';
import { bytesToHex } from '@noble/hashes/utils';
import { bitcoinMessageHash } from '../wcBitcoinProof';

describe('Bitcoin BIP-322 message hash', () => {
    it('matches the empty message vector', () => {
        expect(bytesToHex(bitcoinMessageHash(''))).toBe(
            'c90c269c4f8fcbe6880f72a721ddfbf1914268a794cbb21cfafee13770ae19f1'
        );
    });

    it('matches the Hello World vector', () => {
        expect(bytesToHex(bitcoinMessageHash('Hello World'))).toBe(
            'f0eb03b1a75ac6d9847f55c624a99169b5dccba2a31f5b23bea77ba270de0a7a'
        );
    });
});

import { hexToBytes } from '@noble/hashes/utils';
import { bitcoinVirtualTransactions } from '../wcBitcoinProof';

describe('BIP-322 virtual transactions', () => {
    const hash = hexToBytes(
        '2b05d564e6a7a33c087f16e0f730d1440123799d'
    );

    it('matches the empty message transaction hashes', () => {
        const result = bitcoinVirtualTransactions('', hash);

        expect(bytesToHex(result.toSpendTxid)).toBe(
            'c5680aa69bb8d860bf82d4e9cd3504b55dde018de765a91bb566283c545a99a7'
        );

        expect(bytesToHex(result.toSignTxid)).toBe(
            '1e9654e951a5ba44c8604c4de6c67fd78a27e81dcadcfe1edf638ba3aaebaed6'
        );
    });

    it('matches the Hello World transaction hashes', () => {
        const result = bitcoinVirtualTransactions('Hello World', hash);

        expect(bytesToHex(result.toSpendTxid)).toBe(
            'b79d196740ad5217771c1098fc4a4b51e0535c32236c71f1ea4d61a2d603352b'
        );

        expect(bytesToHex(result.toSignTxid)).toBe(
            '88737ae86f2077145f93cc4b153ae9a1cb8d56afa511988c149c5c8c9d93bddf'
        );
    });

    it('rejects invalid public key hash length', () => {
        expect(() =>
            bitcoinVirtualTransactions('test', new Uint8Array(19))
        ).toThrow();
    });
});

import { secp256k1 } from '@noble/curves/secp256k1';
import { ripemd160 } from '@noble/hashes/ripemd160';
import { sha256 } from '@noble/hashes/sha256';
import {
    bitcoinSigningDigest,
    signBitcoinSimpleWitness
} from '../wcBitcoinProof';

describe('BIP-322 P2WPKH signing', () => {
    it('verifies the published reference signature', () => {
        const witness = Buffer.from(
            'AkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=',
            'base64'
        );

        const length = witness[1];
        const der = witness.subarray(2, 1 + length);
        const pub = witness.subarray(3 + length);
        const hash = ripemd160(sha256(pub));
        const sig = secp256k1.Signature.fromDER(der);

        expect(bytesToHex(hash)).toBe(
            '2b05d564e6a7a33c087f16e0f730d1440123799d'
        );

        expect(secp256k1.verify(
            sig.toCompactRawBytes(),
            bitcoinSigningDigest('Hello World', hash),
            pub,
            { prehash: false, lowS: true }
        )).toBe(true);
    });

    it('signs a message with a synthetic test key', () => {
        const key = new Uint8Array(32);
        key[31] = 1;

        const pub = secp256k1.getPublicKey(key, true);
        const hash = ripemd160(sha256(pub));

        const witness = signBitcoinSimpleWitness(
            'Keeper BTC test', hash, key
        );

        const len = witness[1];
        const signature = secp256k1.Signature.fromDER(
            witness.subarray(2, 1 + len)
        );

        expect(secp256k1.verify(
            signature.toCompactRawBytes(),
            bitcoinSigningDigest('Keeper BTC test', hash),
            pub,
            { prehash: false, lowS: true }
        )).toBe(true);

        expect(secp256k1.verify(
            signature.toCompactRawBytes(),
            bitcoinSigningDigest('Changed message', hash),
            pub,
            { prehash: false, lowS: true }
        )).toBe(false);
    });

    it('rejects an unrelated address', () => {
        const key = new Uint8Array(32);
        key[31] = 1;

        expect(() =>
            signBitcoinSimpleWitness(
                'test', new Uint8Array(20), key
            )
        ).toThrow();
    });
});
