import { hexToBytes } from '@noble/hashes/utils';

export const BITCOIN_MAINNET =
    'bip122:000000000019d6689c085ae165831e93';

const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

export const decodeBitcoinAddress = (address: string): Uint8Array => {
    if (!/^bc1q[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}$/.test(address)) {
        throw new Error('Expected Bitcoin Mainnet P2WPKH address');
    }

    const words = [...address.slice(3)].map(c => alphabet.indexOf(c));
    const generators = [
        0x3b6a57b2, 0x26508e6d, 0x1ea119fa,
        0x3d4233dd, 0x2a1462b3
    ];

    let checksum = 1;
    for (const value of [3, 3, 0, 2, 3, ...words]) {
        const top = checksum >>> 25;
        checksum = ((checksum & 0x1ffffff) << 5) ^ value;

        for (let i = 0; i < 5; i++) {
            if ((top >>> i) & 1) checksum ^= generators[i];
        }
    }

    if (checksum !== 1) {
        throw new Error('Invalid Bitcoin address checksum');
    }

    const bytes: number[] = [];
    let buffer = 0;
    let bits = 0;

    for (const word of words.slice(1, -6)) {
        buffer = (buffer << 5) | word;
        bits += 5;

        if (bits >= 8) {
            bits -= 8;
            bytes.push((buffer >>> bits) & 255);
        }
    }

    if (bytes.length !== 20 || bits !== 0) {
        throw new Error('Invalid witness program');
    }

    return Uint8Array.from(bytes);
};

export const decodeBitcoinMessageRequest = (params: unknown) => {
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
        throw new Error('Invalid Bitcoin request');
    }

    const { address, message, protocol } =
        params as Record<string, unknown>;

    if (
        typeof address !== 'string' ||
        protocol !== 'bip322' ||
        typeof message !== 'string' ||
        !/^(?:[0-9a-fA-F]{2}){1,4096}$/.test(message)
    ) {
        throw new Error('Invalid BIP-322 parameters');
    }

    const publicKeyHash = decodeBitcoinAddress(address);

    const text = new TextDecoder('utf-8', {
        fatal: true,
        ignoreBOM: true
    }).decode(hexToBytes(message));

    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
        throw new Error('Unsupported message characters');
    }

    return { address, message: text, publicKeyHash };
};
