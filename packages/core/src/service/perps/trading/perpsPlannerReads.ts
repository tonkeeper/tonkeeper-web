import type { PerpsScope } from '@tonkeeper/chainkit';

import type { Integrator, TradingScreen } from '../../../perpsApiGenerated';
import { PerpsApi, toPerpsApiError } from '../perpsApi';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import { PerpsBackendMapping, PerpsMarketMath } from './perpsBackendMapping';
import { PerpsPlannerMapping } from './perpsPlannerMapping';
import type {
    PerpetualMarketSnapshot,
    PerpsMarketContext,
    PerpsTradeIntent
} from './perpsPlannerModels';
import { PerpsScaled, toInt64, unixMs } from './perpsScaled';
import type { PerpsServerClock } from './perpsServerClock';
import {
    perpsSignedMarket,
    requirePerpsPositionDetailMarket,
    requirePerpsScreenMarket
} from './perpsSignedMarketCheck';
import { PerpsTradingError } from './perpsTradingError';

/** The network the planner host reads the market through. */
export interface PerpsPlannerReads {
    readonly api: PerpsApi;
    readonly readIntegrator: (walletId: string) => Promise<Integrator>;
    readonly serverClock: PerpsServerClock;
    /** Issues a new read-only token; `false` when none could be issued. */
    readonly reissueReadOnlyToken: () => Promise<boolean>;
    /** The signed `perps_security` in force; `undefined` when none verifies. */
    readonly securityConfig: () => Promise<PerpsSecurityConfig | undefined>;
}

export interface PerpsMarketContextRequest {
    readonly walletId: string;
    readonly marketId: bigint;
    readonly scope: PerpsScope;
    readonly environment: string;
    readonly liveMark?: number;
    readonly openInitialMarginBps?: number;
    /** A screen read already in flight; a failed one is read again. */
    readonly preRead?: Promise<TradingScreen>;
}

const reissuing = async <T>(reads: PerpsPlannerReads, read: () => Promise<T>): Promise<T> => {
    try {
        return await read();
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (!error.isReadOnlyTokenUnavailable || !(await reads.reissueReadOnlyToken())) throw e;
        return read();
    }
};

export const readMarketContext = async (
    reads: PerpsPlannerReads,
    request: PerpsMarketContextRequest
): Promise<PerpsMarketContext> => {
    const { api } = reads;
    const { walletId, marketId, scope } = request;
    const now = PerpsPlannerMapping.nowUnixMs();
    // Neither read depends on the other, and this runs on every quote.
    const screenRead = reissuing(reads, async () => {
        const taken = await request.preRead?.catch(() => undefined);
        return taken ?? api.screens.getTradingScreen({ market: Number(marketId) });
    });
    const integratorRead = reads.readIntegrator(walletId);
    integratorRead.catch(() => undefined);
    const securityRead = reads.securityConfig();
    securityRead.catch(() => undefined);
    const screen = await screenRead;
    if (reads.serverClock.isDeviceClockSkewed) {
        throw new PerpsTradingError('deviceClockSkew');
    }
    const { market } = screen;
    if (!market) throw new PerpsTradingError('validation', 'trading screen has no market');
    const signed = perpsSignedMarket(Number(marketId), market, await securityRead);
    requirePerpsScreenMarket(Number(marketId), screen);
    const integrator = await integratorRead;
    const rules = PerpsPlannerMapping.rules({
        market,
        signed,
        environment: request.environment,
        receivedAtUnixMs: now,
        integrator
    });
    let resting = PerpsPlannerMapping.restingOrders(screen.openOrders, rules);
    let ordersKnown = PerpsBackendMapping.ordersReadable(screen);
    if (!ordersKnown) {
        const detail = await api.positions
            .getOpenPosition({ id: PerpsPlannerMapping.tkPositionId(marketId) })
            .catch(() => undefined);
        if (detail?.autoCloseKnown === true) {
            requirePerpsPositionDetailMarket(Number(marketId), detail);
            resting = PerpsPlannerMapping.autoCloseRestingOrders(
                detail.autoClose,
                detail.position?.side,
                rules
            );
            ordersKnown = true;
        }
    }
    const accountSnapshot = PerpsPlannerMapping.context({
        scope,
        marketId,
        screen,
        rules,
        receivedAtUnixMs: now,
        restingOrders: resting,
        ordersKnown
    });
    const mark = PerpsPlannerMapping.markPrice({
        decimal: market.markPrice,
        live: request.liveMark,
        decimals: rules.scale.priceDecimals,
        nowUnixMs: now
    });
    return {
        walletId,
        scope,
        rules,
        venueTakerFeePpm:
            integrator.venueTakerFee === undefined
                ? undefined
                : toInt64(integrator.venueTakerFee, 'venue_taker_fee'),
        accountSnapshot,
        symbol: signed.symbol,
        leverage: screen.position?.leverage,
        entryPrice: PerpsMarketMath.optionalDouble(screen.position?.avgEntryPrice),
        limitOrders: PerpsBackendMapping.limitOrders(screen.openOrders),
        mark,
        nowUnixMs: now
    };
};

/**
 * The book slice a plan prices against, or only the mark when it takes no
 * liquidity. A book stamped later than the device's now by more than the
 * planner tolerates means the device clock is behind.
 */
export const readMarketSnapshot = async (
    reads: PerpsPlannerReads,
    intent: PerpsTradeIntent,
    context: PerpsMarketContext,
    coverageQuote?: bigint
): Promise<PerpetualMarketSnapshot | undefined> => {
    const need = PerpsPlannerMapping.snapshotNeed(intent, context);
    const { rules, scope } = context;
    if (!need.side) {
        if (!need.includeMark) return undefined;
        return PerpsPlannerMapping.markSnapshot({
            marketId: rules.marketId,
            environment: scope.environment,
            mark: context.mark,
            receivedAtUnixMs: PerpsPlannerMapping.nowUnixMs()
        });
    }
    const coverage = coverageQuote ?? need.coverageQuote;
    const book = await reads.api.orderbook.getTruncatedOrderBook({
        market: Number(rules.marketId),
        side: PerpsPlannerMapping.bookSide(need.side),
        feeRate: PerpsScaled.feeRate(PerpsPlannerMapping.effectiveTakerFeePpm(intent, rules)),
        notional: PerpsScaled.decimalString(coverage, rules.scale.quoteDecimals)
    });
    const now = PerpsPlannerMapping.nowUnixMs();
    const bookUpdatedAt = unixMs(book.updatedAt, 'updated_at');
    if (bookUpdatedAt - now > PerpsPlannerMapping.freshnessPolicy().maxFutureSkewUnixMs) {
        throw new PerpsTradingError('deviceClockSkew');
    }
    return PerpsPlannerMapping.marketSnapshot({
        side: need.side,
        coverageQuote: coverage,
        book,
        mark: context.mark,
        marketId: rules.marketId,
        rules,
        environment: scope.environment,
        receivedAtUnixMs: now
    });
};
