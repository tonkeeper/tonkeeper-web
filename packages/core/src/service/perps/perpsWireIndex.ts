import { PerpsTradingError } from './trading/perpsTradingError';

/**
 * A Lighter order index as the perps client hands it on: a JSON number while
 * it is a safe integer, the exact decimal digits once it is not. tk-perps sends
 * indexes as numbers, and they grow with the market id: past market ~30 they
 * exceed 2^53, where `JSON.parse` would round them to some other order.
 */
export type PerpsWireIndex = number | string;

const ORDER_INDEX_LITERAL = /("(?:client_)?order_index"\s*:\s*)(-?\d{16,})(?=\s*[,}\]])/g;

export const keepExactOrderIndexes = (json: string): string =>
    json.replace(ORDER_INDEX_LITERAL, (literal, key: string, digits: string) =>
        Number.isSafeInteger(Number(digits)) ? literal : `${key}"${digits}"`
    );

/** Hands JSON bodies on with every unsafe order index quoted, before anything parses them. */
export const exactOrderIndexFetch =
    (fetchImpl: typeof fetch): typeof fetch =>
    async (input, init) => {
        const response = await fetchImpl(input, init);
        if (!(response.headers.get('content-type') ?? '').includes('json')) return response;
        const body = await response.clone().text();
        const exact = keepExactOrderIndexes(body);
        if (exact === body) return response;
        return new Response(exact, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
        });
    };

/** The exact index, or `undefined` for anything that is not a whole number. */
export const perpsWireIndex = (value: PerpsWireIndex | null | undefined): bigint | undefined => {
    if (typeof value === 'number') return Number.isSafeInteger(value) ? BigInt(value) : undefined;
    if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value);
    return undefined;
};

export const requirePerpsWireIndex = (value: PerpsWireIndex, field: string): bigint => {
    const index = perpsWireIndex(value);
    if (index === undefined) {
        throw new PerpsTradingError('validation', `${field} is not an integer`);
    }
    return index;
};
