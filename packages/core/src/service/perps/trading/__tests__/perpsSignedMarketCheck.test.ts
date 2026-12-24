/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';

import type { Market, TradingScreen } from '../../../../perpsApiGenerated';
import { isPerpsMarketListed, perpsSignedSymbols } from '../../perpsMarkets';
import type { PerpsSecurityConfig, PerpsSignedMarket } from '../../perpsSecurityConfig';
import { perpsSignedMarket, requirePerpsScreenMarket } from '../perpsSignedMarketCheck';
import { PerpsTradingError } from '../perpsTradingError';

const ETH: PerpsSignedMarket = {
    marketId: 0,
    symbol: 'ETH',
    priceDecimals: 2,
    sizeDecimals: 4,
    quoteDecimals: 6,
    minBaseAmount: '0.0020',
    minQuoteAmount: '10.000000',
    maxLeverage: 50
};

const configWith = (...markets: PerpsSignedMarket[]): PerpsSecurityConfig => ({
    version: 2,
    hermesDelegate: '0x0000000000000000000000000000000000000000',
    hermesDelegateChains: new Set(),
    changePubKeyContract: '0x0000000000000000000000000000000000000000',
    relayTonDepositories: new Set(),
    tonOmnistonEscrows: new Set(),
    relayEvmDepositories: {},
    relayEvmRouters: {},
    relayTronDepositories: new Set(),
    relayBitcoinDepositories: new Set(),
    relayLighterAccounts: new Set(),
    markets: new Map(markets.map(market => [market.marketId, market]))
});

const served: Market = {
    marketIndex: 0,
    symbol: 'ETH',
    priceDecimals: 2,
    sizeDecimals: 4,
    minSizeBase: '0.002',
    minSizeQuote: '10',
    maxLeverage: 50
};

const refusal = (run: () => unknown) => {
    try {
        run();
    } catch (e) {
        return e instanceof PerpsTradingError ? e.kind : 'other';
    }
    return undefined;
};

describe('perpsSignedMarket', () => {
    it('returns the signed entry of a market served as signed', () => {
        expect(perpsSignedMarket(0, served, configWith(ETH))).toBe(ETH);
    });

    it('refuses a served scale, minimum or leverage that differs', () => {
        const config = configWith(ETH);
        for (const market of [
            { ...served, priceDecimals: 3 },
            { ...served, sizeDecimals: 3 },
            { ...served, minSizeBase: '0.003' },
            { ...served, minSizeQuote: undefined },
            { ...served, maxLeverage: 20 },
            { ...served, symbol: 'BTC' },
            { ...served, marketIndex: 1 }
        ]) {
            expect(refusal(() => perpsSignedMarket(0, market, config))).toBe('validation');
        }
    });

    it('makes trading unavailable without a config, an entry or leverage', () => {
        expect(refusal(() => perpsSignedMarket(0, served, undefined))).toBe('tradingUnavailable');
        expect(refusal(() => perpsSignedMarket(0, served, configWith()))).toBe(
            'tradingUnavailable'
        );
        expect(
            refusal(() => perpsSignedMarket(0, served, configWith({ ...ETH, maxLeverage: 0 })))
        ).toBe('tradingUnavailable');
        expect(refusal(() => perpsSignedMarket(40000, served, configWith(ETH)))).toBe(
            'tradingUnavailable'
        );
    });
});

describe('requirePerpsScreenMarket', () => {
    it('refuses a position or an order of another market', () => {
        const screen: TradingScreen = {
            position: { marketIndex: 0 },
            openOrders: [{ marketIndex: 0 }, { marketIndex: 1, orderIndex: 7 }]
        };
        expect(refusal(() => requirePerpsScreenMarket(0, screen))).toBe('validation');
        expect(
            refusal(() => requirePerpsScreenMarket(0, { ...screen, openOrders: [] }))
        ).toBeUndefined();
    });
});

describe('perps market listing', () => {
    it('shows only markets listed under the same id and symbol', () => {
        const signed = perpsSignedSymbols(configWith(ETH));
        expect(isPerpsMarketListed(signed, 0, 'ETH')).toBe(true);
        expect(isPerpsMarketListed(signed, 0, 'BTC')).toBe(false);
        expect(isPerpsMarketListed(signed, 1, 'BTC')).toBe(false);
    });

    it('shows every market without a config or with one that lists none', () => {
        expect(perpsSignedSymbols(undefined)).toBeUndefined();
        expect(perpsSignedSymbols(configWith())).toBeUndefined();
        expect(isPerpsMarketListed(undefined, 1, 'BTC')).toBe(true);
    });
});
