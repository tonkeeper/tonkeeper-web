import BigNumber from 'bignumber.js';

export interface SolanaTransferParams {
    address: string;
    /** `sol/mainnet/coin`, or `sol/mainnet/spl/<mint>` with the mint's casing kept. */
    assetId: string;
    /**
     * Whole units of the named asset, exactly as the link writes them.
     * Solana Pay never denominates in atomic units, so the value only
     * becomes an amount once the asset's decimals are known.
     */
    decimalAmount?: string;
}

const SCHEME = 'solana:';
const PUBLIC_KEY_LENGTH = 32;
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DECIMAL_AMOUNT_PATTERN = /^\d+(\.\d*)?$/;

/** Decoded byte length of a base58 string, or `null` when it is not base58. */
function base58ByteLength(value: string): number | null {
    let number = 0n;
    for (const char of value) {
        const digit = BASE58_ALPHABET.indexOf(char);
        if (digit === -1) return null;
        number = number * 58n + BigInt(digit);
    }
    let leadingZeros = 0;
    while (leadingZeros < value.length && value[leadingZeros] === '1') leadingZeros += 1;
    let length = 0;
    while (number > 0n) {
        number >>= 8n;
        length += 1;
    }
    return leadingZeros + length;
}

const isPublicKey = (value: string): boolean =>
    value !== '' && base58ByteLength(value) === PUBLIC_KEY_LENGTH;

function splitOnce(value: string, separator: string): [string, string | undefined] {
    const index = value.indexOf(separator);
    if (index === -1) return [value, undefined];
    return [value.slice(0, index), value.slice(index + 1)];
}

/** First occurrence of a name wins; a name without a value still counts. */
function parseQuery(query: string | undefined): Map<string, string> {
    const result = new Map<string, string>();
    if (!query) return result;
    for (const pair of query.split('&')) {
        if (pair === '') continue;
        const [name, value = ''] = splitOnce(pair, '=');
        if (name === '' || result.has(name)) continue;
        try {
            result.set(name, decodeURIComponent(value));
        } catch (e) {
            result.set(name, value);
        }
    }
    return result;
}

/**
 * Solana Pay transfer requests: `solana:<recipient>?amount=…&spl-token=…`.
 * A `reference` or a `memo` becomes part of the transaction the link asks
 * for and the send flow can carry neither, so such a link is rejected
 * instead of being paid without them. `label` and `message` are display
 * only. A transaction request (`solana:https://…`) names an endpoint, not
 * a recipient, and fails the public-key check.
 */
export function parseSolanaTransferLink(url: string): SolanaTransferParams | null {
    const link = url.trim();
    if (!link.toLowerCase().startsWith(SCHEME)) return null;

    const [recipient, query] = splitOnce(link.slice(SCHEME.length), '?');
    if (!isPublicKey(recipient)) return null;

    const params = parseQuery(query);
    if (params.has('reference')) return null;
    if ((params.get('memo') ?? '') !== '') return null;

    const mint = params.get('spl-token');
    if (mint !== undefined && !isPublicKey(mint)) return null;

    const amount = params.get('amount');
    if (amount !== undefined && !DECIMAL_AMOUNT_PATTERN.test(amount)) return null;

    return {
        address: recipient,
        assetId: mint === undefined ? 'sol/mainnet/coin' : `sol/mainnet/spl/${mint}`,
        decimalAmount: amount
    };
}

/**
 * Atomic units of a whole-unit amount, or `null` when it is finer than
 * `decimals` allow — the link's amount is never rounded.
 */
export function decimalAmountToAtomicUnits(decimalAmount: string, decimals: number): string | null {
    const value = new BigNumber(decimalAmount);
    if (!value.isFinite() || (value.decimalPlaces() ?? 0) > decimals) return null;
    return value.shiftedBy(decimals).toFixed(0);
}
