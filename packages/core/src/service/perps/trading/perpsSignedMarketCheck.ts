import type { Market, OpenPositionDetail, TradingScreen } from '../../../perpsApiGenerated';
import {
    isPlainPerpsAmount,
    PERPS_SIGNABLE_MARKET_IDS,
    PerpsSecurityConfig,
    PerpsSignedMarket
} from '../perpsSecurityConfig';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsTradingErrorKind } from './perpsTradingError';

/**
 * The served market does not match the signed config, or a read names another
 * market than the one asked for. Nothing was signed, and a later read may
 * match again, so work left in the journal waits instead of being dropped.
 */
export class PerpsSignedMarketRefusal extends PerpsTradingError {
    constructor(kind: PerpsTradingErrorKind, detail: string) {
        super(kind, detail);
        this.name = 'PerpsSignedMarketRefusal';
    }
}

/** `0010.500` and `10.5` are one amount. */
const amountKey = (value: string): string => {
    const [whole, fraction = ''] = value.split('.');
    const integer = whole.replace(/^0+(?=\d)/, '');
    const decimals = fraction.replace(/0+$/, '');
    return decimals ? `${integer}.${decimals}` : integer;
};

const mismatch = (marketId: number, field: string, served: unknown, signed: unknown) =>
    new PerpsSignedMarketRefusal(
        'validation',
        `market ${marketId} ${field} ${String(
            served
        )} differs from the signed perps config's ${String(signed)}`
    );

const requireSame = (marketId: number, field: string, served: unknown, signed: unknown) => {
    if (served !== signed) throw mismatch(marketId, field, served, signed);
};

const requireSameAmount = (
    marketId: number,
    field: string,
    served: string | undefined,
    signed: string
) => {
    if (!isPlainPerpsAmount(served) || amountKey(served) !== amountKey(signed)) {
        throw mismatch(marketId, field, served, signed);
    }
};

/**
 * The signed entry of the market a plan is built for. A market the signed
 * config does not list, or one whose served scale, minimums or leverage
 * differ from it, is refused before anything is planned or signed.
 */
export const perpsSignedMarket = (
    marketId: number,
    market: Market,
    config: PerpsSecurityConfig | undefined
): PerpsSignedMarket => {
    if (
        !Number.isInteger(marketId) ||
        marketId < PERPS_SIGNABLE_MARKET_IDS.min ||
        marketId > PERPS_SIGNABLE_MARKET_IDS.max
    ) {
        throw new PerpsSignedMarketRefusal(
            'tradingUnavailable',
            `market ${marketId} is out of the signable range`
        );
    }
    if (!config) {
        throw new PerpsTradingError('tradingUnavailable', 'no verified perps security config');
    }
    const signed = config.markets.get(marketId);
    if (!signed) {
        throw new PerpsSignedMarketRefusal(
            'tradingUnavailable',
            `market ${marketId} is not in the signed perps config`
        );
    }
    if (signed.maxLeverage < 1) {
        throw new PerpsSignedMarketRefusal(
            'tradingUnavailable',
            `the signed perps config allows no leverage on market ${marketId}`
        );
    }
    requireSame(marketId, 'market_index', market.marketIndex, marketId);
    requireSame(marketId, 'symbol', market.symbol, signed.symbol);
    requireSame(marketId, 'price_decimals', market.priceDecimals, signed.priceDecimals);
    requireSame(marketId, 'size_decimals', market.sizeDecimals, signed.sizeDecimals);
    requireSameAmount(marketId, 'min_size_base', market.minSizeBase, signed.minBaseAmount);
    requireSameAmount(marketId, 'min_size_quote', market.minSizeQuote, signed.minQuoteAmount);
    requireSame(marketId, 'max_leverage', market.maxLeverage, signed.maxLeverage);
    return signed;
};

const requireMarket = (marketId: number, subject: string, served: number | undefined) => {
    if (served !== marketId) {
        throw new PerpsSignedMarketRefusal(
            'validation',
            `${subject} is served for market ${served}, not the requested ${marketId}`
        );
    }
};

/** The position and every order a trading screen serves belong to the market it was read for. */
export const requirePerpsScreenMarket = (marketId: number, screen: TradingScreen): void => {
    if (screen.position) requireMarket(marketId, 'the position', screen.position.marketIndex);
    for (const order of screen.openOrders ?? []) {
        requireMarket(marketId, `order ${order.orderIndex ?? '?'}`, order.marketIndex);
    }
};

export const requirePerpsPositionDetailMarket = (
    marketId: number,
    detail: OpenPositionDetail
): void => requireMarket(marketId, 'the position detail', detail.position?.marketIndex);
