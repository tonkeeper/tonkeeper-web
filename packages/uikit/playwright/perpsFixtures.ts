import type { Account } from '@tonkeeper/core/dist/perpsApiGenerated/models/Account';
import type { PerpsMarketSummary } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { AccountToJSON } from '@tonkeeper/core/dist/perpsApiGenerated/models/Account';
import { AssetDetailsResponseToJSON } from '@tonkeeper/core/dist/tradingApiGenerated/models/AssetDetailsResponse';
import { AssetsCatalogResponseToJSON } from '@tonkeeper/core/dist/tradingApiGenerated/models/AssetsCatalogResponse';
import type { MarketItem } from '@tonkeeper/core/dist/tradingApiGenerated/models/MarketItem';
import type { PerpMarket } from '@tonkeeper/core/dist/tradingApiGenerated/models/PerpMarket';

/**
 * Perps data for component tests, in the shape the backends send it: the
 * generated models' `ToJSON` produce the bodies the mocks in
 * `perpsMocks.ts` answer with, so a screen reads them through its real
 * client and mapping.
 */

export const PERPS_IMAGE_HOST = 'https://assets.tonkeeper.test/perps';

export interface PerpsMarketFixture {
    marketId: number;
    symbol: string;
    name: string;
    image: string;
    maxLeverage: number;
    /** USD, decimal string. */
    price: string;
    /** Percent, decimal string. */
    change24hPercent: string;
    volume24hUsd: string;
    openInterestUsd: string;
    /** Fraction per hour; absent while the venue has none. */
    fundingRateHourly?: string;
}

const market = (
    fixture: Omit<PerpsMarketFixture, 'image'> & { image?: string }
): PerpsMarketFixture => ({ image: `${PERPS_IMAGE_HOST}/${fixture.marketId}.png`, ...fixture });

export const PERPS_MARKETS = {
    btc: market({
        marketId: 1,
        symbol: 'BTC',
        name: 'Bitcoin',
        maxLeverage: 50,
        price: '97234.5',
        change24hPercent: '2.41',
        volume24hUsd: '1534000000',
        openInterestUsd: '612400000',
        fundingRateHourly: '0.0000125'
    }),
    eth: market({
        marketId: 0,
        symbol: 'ETH',
        name: 'Ethereum',
        maxLeverage: 50,
        price: '3412.18',
        change24hPercent: '-1.27',
        volume24hUsd: '820500000',
        openInterestUsd: '301900000',
        fundingRateHourly: '-0.0000031'
    }),
    sol: market({
        marketId: 2,
        symbol: 'SOL',
        name: 'Solana',
        maxLeverage: 25,
        price: '182.4',
        change24hPercent: '0',
        volume24hUsd: '210000000',
        openInterestUsd: '98200000'
    }),
    gold: market({
        marketId: 92,
        symbol: 'XAU',
        name: 'Gold Spot, Troy Ounce, London Bullion Market Association',
        maxLeverage: 20,
        price: '2654.3',
        change24hPercent: '0.35',
        volume24hUsd: '45200000',
        openInterestUsd: '12800000',
        fundingRateHourly: '0.0000012'
    }),
    pepe: market({
        marketId: 4,
        symbol: 'PEPE',
        name: 'Pepe',
        maxLeverage: 3,
        price: '0.00001234',
        change24hPercent: '-12.84',
        volume24hUsd: '5400000',
        openInterestUsd: '999999'
    }),
    bonk: market({
        marketId: 117,
        symbol: '1000BONK',
        name: 'Bonk',
        maxLeverage: 100,
        price: '0.031852',
        change24hPercent: '148.06',
        volume24hUsd: '1234567890123',
        openInterestUsd: '7600000000'
    })
} satisfies Record<string, PerpsMarketFixture>;

export const PERPS_MARKET_LIST: PerpsMarketFixture[] = [
    PERPS_MARKETS.btc,
    PERPS_MARKETS.eth,
    PERPS_MARKETS.sol,
    PERPS_MARKETS.gold,
    PERPS_MARKETS.pepe,
    PERPS_MARKETS.bonk
];

export const perpsTicker = (fixture: PerpsMarketFixture) => `${fixture.symbol}/USD`;

/** Mark prices for `fixtures`, keyed by Hermes ticker. */
export const perpsMarkPrices = (
    fixtures: PerpsMarketFixture[],
    price: (fixture: PerpsMarketFixture) => string = f => f.price
): Record<string, string> =>
    Object.fromEntries(fixtures.map(fixture => [perpsTicker(fixture), price(fixture)]));

/** The catalog row as the app holds it, for components that take markets as props. */
export const perpsMarketSummary = (fixture: PerpsMarketFixture): PerpsMarketSummary => ({
    marketId: fixture.marketId,
    symbol: fixture.symbol,
    name: fixture.name,
    image: fixture.image,
    maxLeverage: fixture.maxLeverage,
    price: fixture.price,
    change24hPercent: fixture.change24hPercent,
    volume24h: fixture.volume24hUsd
});

const assetId = (fixture: PerpsMarketFixture) => `lighter/mainnet/market/${fixture.marketId}`;

const AS_OF = new Date('2026-11-10T09:00:00Z');

const catalogItem = (fixture: PerpsMarketFixture): MarketItem => ({
    asset: {
        assetType: 'perpetuals',
        id: assetId(fixture),
        symbol: fixture.symbol,
        name: fixture.name,
        decimals: 6,
        trustScore: 100,
        imageUrl: fixture.image,
        isScam: false,
        verification: 'whitelist',
        leverage: fixture.maxLeverage
    },
    metrics: {
        volume: fixture.volume24hUsd,
        price: fixture.price,
        change24hPercent: fixture.change24hPercent,
        provider: 'lighter',
        asOf: AS_OF
    }
});

/** A `GET /api/v2/trading/assets?tab=perpetuals` page. */
export const perpsCatalogBody = (fixtures: PerpsMarketFixture[], nextCursor?: string) =>
    AssetsCatalogResponseToJSON({
        items: fixtures.map(catalogItem),
        nextCursor: nextCursor ?? '',
        dataFreshnessSec: 5
    });

/** A market's Lighter rules and metrics, as the asset details carry them. */
export const perpMarket = (fixture: PerpsMarketFixture): PerpMarket => ({
    marketIndex: fixture.marketId,
    symbol: fixture.symbol,
    baseAsset: fixture.symbol,
    quoteAsset: 'USDC',
    status: 'active',
    priceDecimals: 6,
    sizeDecimals: 4,
    tickSize: '0.000001',
    stepSize: '0.0001',
    minSizeBase: '0.0001',
    maxSizeBase: '1000000',
    minSizeQuote: '10',
    maxSizeQuote: '10000000',
    maxLeverage: fixture.maxLeverage,
    makerFeePct: '0',
    takerFeePct: '0',
    initialMarginFraction: 1 / fixture.maxLeverage,
    maintenanceMarginFraction: 0.6 / fixture.maxLeverage,
    closeoutMarginFraction: 0.4 / fixture.maxLeverage,
    fundingRateHourly: fixture.fundingRateHourly,
    openInterestUsd: fixture.openInterestUsd,
    volume24hUsd: fixture.volume24hUsd,
    lastPrice: fixture.price,
    indexPrice: fixture.price,
    markPrice: fixture.price,
    priceChange24h: fixture.change24hPercent,
    high24h: fixture.price,
    low24h: fixture.price
});

/**
 * A `GET /api/v2/trading/assets/{id}/details` body. `perps: false` drops the
 * market, which is how the server answers for an asset that isn't a perp.
 */
export const perpsMarketDetailsBody = (
    fixture: PerpsMarketFixture,
    options: { about?: string; perps?: boolean } = {}
) =>
    AssetDetailsResponseToJSON({
        asset: {
            assetType: 'perpetuals',
            id: assetId(fixture),
            symbol: fixture.symbol,
            name: fixture.name,
            decimals: 6,
            trustScore: 100,
            imageUrl: fixture.image,
            isScam: false,
            verification: 'whitelist',
            perps: options.perps === false ? undefined : perpMarket(fixture)
        },
        sections: {
            about: { enabled: options.about !== undefined, text: options.about },
            overview: { enabled: false },
            tradingActivity: { enabled: false },
            links: { enabled: false, items: [] }
        },
        dataFreshnessSec: 5,
        infoSource: { displayedName: 'Lighter', url: 'https://lighter.xyz' }
    });

const L1_ADDRESS = '0x8C1d2a3b4C5d6E7f8091a2B3c4D5e6F708192a3B';

/** Every `GET /tk-perps/public-api/v1/account` answer the screens tell apart. */
export const PERPS_ACCOUNTS = {
    unbound: { status: 'not_registered' },
    inactive: { status: 'inactive', l1Address: L1_ADDRESS },
    active: {
        status: 'active',
        l1Address: L1_ADDRESS,
        accountIndex: 281,
        hasL2Key: true,
        collateral: '1250.75',
        equity: '1312.4',
        availableBalance: '1250.75'
    },
    activeLargeBalance: {
        status: 'active',
        l1Address: L1_ADDRESS,
        accountIndex: 281,
        hasL2Key: true,
        availableBalance: '12345678.987'
    },
    needsActivation: {
        status: 'active',
        l1Address: L1_ADDRESS,
        accountIndex: 281,
        hasL2Key: false,
        availableBalance: '40'
    }
} satisfies Record<string, Account>;

export const perpsAccountBody = (account: Account) => AccountToJSON(account);
