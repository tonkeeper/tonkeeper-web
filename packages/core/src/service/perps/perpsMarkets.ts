import { ResponseError } from '../../tradingApiGenerated';
import {
    getAssetDetails,
    getTradingAssets,
    TradingAssetsFilter,
    TradingAssetsSort,
    TradingMarketAsset,
    TradingPerpMarket
} from '../tradingService';
import type { PerpsSecurityConfig } from './perpsSecurityConfig';
import { isPerpsWireDecimal } from './perpsWireDecimal';

export const PERPS_MARKETS_PAGE_SIZE = 50;

/** How long market details stay fresh before a read goes back to the server. */
export const PERPS_MARKET_DETAILS_LIFETIME_MS = 120_000;

const MARKET_ASSET_ID_PREFIX = 'lighter/mainnet/market/';
const LEGACY_MARKET_ASSET_ID_PREFIX = 'lighter/mainnet/';

export const perpsMarketAssetId = (marketId: number): string =>
    `${MARKET_ASSET_ID_PREFIX}${marketId}`;

/** `undefined` for an asset that isn't a Lighter market. */
export const perpsMarketIdFromAssetId = (assetId: string): number | undefined => {
    const prefix = [MARKET_ASSET_ID_PREFIX, LEGACY_MARKET_ASSET_ID_PREFIX].find(p =>
        assetId.startsWith(p)
    );
    if (!prefix) {
        return undefined;
    }
    const rest = assetId.slice(prefix.length);
    return /^\d+$/.test(rest) ? Number(rest) : undefined;
};

/**
 * The symbol of every market the signed config lists. `undefined` without a
 * verified config, or for one that lists no markets: the catalog then shows
 * every market as served.
 */
export const perpsSignedSymbols = (
    config: PerpsSecurityConfig | undefined
): ReadonlyMap<number, string> | undefined => {
    if (!config || config.markets.size === 0) return undefined;
    return new Map([...config.markets.values()].map(market => [market.marketId, market.symbol]));
};

/** A market is shown only under the id and symbol the signed config lists it with. */
export const isPerpsMarketListed = (
    signedSymbols: ReadonlyMap<number, string> | undefined,
    marketId: number,
    symbol: string | undefined
): boolean => !signedSymbols || signedSymbols.get(marketId) === symbol;

/** The Hermes and kandelabr ticker: `BTC/USD`. Lighter quotes in USDC, shown as USD. */
export const perpsMarketTicker = (base: string, quote?: string): string =>
    `${base}/${(quote || 'USD').replace('USDC', 'USD')}`;

/**
 * A decimal from the backend that is absent or within the wire bounds. An empty string counts as
 * absent: the backend sends `max_size_base: ""` for markets with no size cap.
 */
const boundedDecimal = (value: string | null | undefined): boolean =>
    value === undefined ||
    value === null ||
    value === '' ||
    (typeof value === 'string' && isPerpsWireDecimal(value));

const onlyBounded = (value: string | undefined): string | undefined =>
    boundedDecimal(value) ? value : undefined;

const MARKET_DECIMAL_FIELDS = [
    'tickSize',
    'stepSize',
    'minSizeBase',
    'maxSizeBase',
    'minSizeQuote',
    'maxSizeQuote',
    'makerFeePct',
    'takerFeePct',
    'fundingRateHourly',
    'openInterestUsd',
    'lastPrice',
    'indexPrice',
    'markPrice'
] as const;

export type PerpsMarketsSort = 'volume' | 'priceChange' | 'openInterest';

const MARKETS_SORT: Record<PerpsMarketsSort, TradingAssetsSort> = {
    volume: 'volume_24h',
    priceChange: 'price_24h',
    openInterest: 'open_interest_usd'
};

/** A catalog row. Prices are in USD, as decimal strings. */
export interface PerpsMarketSummary {
    marketId: number;
    symbol: string;
    name: string;
    image: string;
    maxLeverage: number;
    price?: string;
    change24hPercent?: string;
    volume24h?: string;
}

const toMarketSummary = (asset: TradingMarketAsset): PerpsMarketSummary | undefined => {
    const marketId = perpsMarketIdFromAssetId(asset.assetId);
    if (marketId === undefined || !asset.symbol) {
        return undefined;
    }
    return {
        marketId,
        symbol: asset.symbol,
        name: asset.name,
        image: asset.image,
        maxLeverage: Math.max(0, asset.maxLeverage ?? 0),
        price: onlyBounded(asset.price),
        change24hPercent: onlyBounded(asset.change24hPercent?.replace('%', '')),
        volume24h: onlyBounded(asset.volume)
    };
};

export interface PerpsMarketsPage {
    items: PerpsMarketSummary[];
    /** `undefined` on the last page. */
    nextCursor?: string;
}

export const getPerpsMarkets = async (args: {
    query?: string;
    sort: PerpsMarketsSort;
    filter?: TradingAssetsFilter;
    cursor?: string;
    pageSize?: number;
    fetchImpl?: typeof fetch;
}): Promise<PerpsMarketsPage> => {
    const page = await getTradingAssets({
        currency: 'usd',
        tab: 'perpetuals',
        query: args.query?.trim() || undefined,
        sort: MARKETS_SORT[args.sort],
        order: 'desc',
        filter: args.filter === 'all' ? undefined : args.filter,
        cursor: args.cursor,
        pageSize: args.pageSize ?? PERPS_MARKETS_PAGE_SIZE,
        fetchImpl: args.fetchImpl
    });
    return {
        items: page.items.flatMap(asset => toMarketSummary(asset) ?? []),
        nextCursor: page.nextCursor || undefined
    };
};

export interface PerpsMarketDetails {
    market: TradingPerpMarket;
    ticker: string;
    name: string;
    image: string;
    about?: string;
    /** Device time of the read, so a live price is shown only when newer. */
    fetchedAtMs: number;
}

/** `undefined` when there is no such market or the asset carries no Lighter market. */
export const getPerpsMarketDetails = async (args: {
    marketId: number;
    lang?: string;
    fetchImpl?: typeof fetch;
}): Promise<PerpsMarketDetails | undefined> => {
    const details = await getAssetDetails({
        assetId: perpsMarketAssetId(args.marketId),
        currency: 'usd',
        lang: args.lang,
        fetchImpl: args.fetchImpl
    }).catch(e => {
        // The server answers an unknown market id with 400, not 404.
        if (e instanceof ResponseError && [400, 404].includes(e.response.status)) {
            return undefined;
        }
        throw e;
    });
    if (!details) return undefined;
    const market = details.asset.perps;
    if (
        !market?.symbol ||
        market.marketIndex !== args.marketId ||
        market.priceDecimals < 0 ||
        market.sizeDecimals < 0 ||
        !MARKET_DECIMAL_FIELDS.every(field => boundedDecimal(market[field]))
    ) {
        return undefined;
    }
    return {
        market,
        ticker: perpsMarketTicker(market.symbol),
        name: details.asset.name || market.symbol,
        image: details.asset.image,
        fetchedAtMs: Date.now(),
        about: (details.about.enabled && details.about.text?.trim()) || undefined
    };
};
