import type {
    PerpetualAccountSnapshot as SdkPerpetualAccountSnapshot,
    PerpetualMarketSnapshot as SdkPerpetualMarketSnapshot,
    PerpsBookSlice as SdkPerpsBookSlice,
    PerpsFeeRates as SdkPerpsFeeRates,
    PerpsFreshness as SdkPerpsFreshness,
    PerpsFreshnessPolicy as SdkPerpsFreshnessPolicy,
    PerpsIntegratorFees as SdkPerpsIntegratorFees,
    PerpsMarginSettings as SdkPerpsMarginSettings,
    PerpsMarketRules as SdkPerpsMarketRules,
    PerpsMarkPrice as SdkPerpsMarkPrice,
    PerpsPositionState as SdkPerpsPositionState,
    PerpsRestingOrder as SdkPerpsRestingOrder,
    PerpsScale as SdkPerpsScale,
    PerpsTradeFailure
} from '@tonkeeper/chainkit';

import { chainkit } from '../../../chains/chainkitLoader';
import type {
    PerpetualAccountSnapshot,
    PerpetualMarketSnapshot,
    PerpsBookSlice,
    PerpsFeeRates,
    PerpsFreshness,
    PerpsFreshnessPolicy,
    PerpsIntegratorFees,
    PerpsMarginSettings,
    PerpsMarketRules,
    PerpsMarkPrice,
    PerpsPositionState,
    PerpsRestingOrder,
    PerpsScale
} from './perpsPlannerModels';
import { PerpsTradingError } from './perpsTradingError';

/*
 * The planner inputs as chain-kit objects. Every converter needs the root SDK
 * loaded (`loadChainkit()`), as `chainkit()` does.
 */

/** A planning call the SDK refused; `failure.kind` is a `PerpsTradeError` entry. */
export class PerpsTradeFailureError extends Error {
    constructor(readonly failure: PerpsTradeFailure) {
        super(`perps planner: ${failure.kind}: ${failure.message}`);
        this.name = 'PerpsTradeFailureError';
    }
}

/** chain-kit's `PerpsResult<T>`, which the package root re-exports without its type parameter. */
interface PerpsResultOf<T> {
    readonly value: T | null | undefined;
    readonly error: PerpsTradeFailure | null | undefined;
}

export const perpsValue = <T>(result: PerpsResultOf<T>): T => {
    const { error, value } = result;
    if (error) throw new PerpsTradeFailureError(error);
    if (value === null || value === undefined) {
        throw new PerpsTradingError(
            'protocolFailure',
            'perps planner returned neither a value nor an error'
        );
    }
    return value;
};

export const toSdkScale = (scale: PerpsScale): SdkPerpsScale =>
    chainkit().PerpsScale.Companion.create(
        scale.priceDecimals,
        scale.baseDecimals,
        scale.quoteDecimals
    );

const toSdkFeeRates = (rates: PerpsFeeRates): SdkPerpsFeeRates =>
    new (chainkit().PerpsFeeRates)(rates.takerFeePpm, rates.makerFeePpm);

export const toSdkIntegratorFees = (fees: PerpsIntegratorFees): SdkPerpsIntegratorFees => {
    const { PerpsIntegratorFees: Fees } = chainkit();
    if (fees.accountIndex === 0n) return Fees.Companion.none();
    return Fees.Companion.create(
        fees.accountIndex,
        toSdkFeeRates(fees.open),
        toSdkFeeRates(fees.close),
        toSdkFeeRates(fees.takeProfit),
        toSdkFeeRates(fees.stopLoss)
    );
};

export const toSdkFreshness = (freshness: PerpsFreshness): SdkPerpsFreshness =>
    new (chainkit().PerpsFreshness)(
        freshness.receivedAtUnixMs,
        freshness.sourceUpdatedAtUnixMs ?? null
    );

export const toSdkFreshnessPolicy = (policy: PerpsFreshnessPolicy): SdkPerpsFreshnessPolicy =>
    new (chainkit().PerpsFreshnessPolicy)(
        policy.maxRulesAgeUnixMs,
        policy.maxAccountSnapshotAgeUnixMs,
        policy.maxMarketSnapshotAgeUnixMs,
        policy.maxMarkAgeUnixMs,
        policy.maxTriggerMarkAgeUnixMs,
        policy.maxFutureSkewUnixMs,
        policy.planLifetimeUnixMs
    );

export const toSdkRules = (rules: PerpsMarketRules): SdkPerpsMarketRules =>
    new (chainkit().PerpsMarketRules)(
        rules.scopeEnvironment,
        rules.marketId,
        rules.quoteAsset,
        rules.tradingStatus,
        toSdkScale(rules.scale),
        rules.priceTick,
        rules.baseStep,
        rules.minBaseAmount,
        rules.maxBaseAmount ?? null,
        rules.minNotionalQuote ?? null,
        rules.maxNotionalQuote ?? null,
        rules.makerFeePpm,
        rules.takerFeePpm,
        rules.minInitialMarginBps,
        rules.maxInitialMarginBps,
        rules.maintenanceMarginBps,
        rules.closeoutMarginBps ?? null,
        rules.priceSlippagePpm,
        rules.tpslPriceSlippagePpm,
        rules.tpslBufferPpm,
        rules.minAdjustMarginQuote,
        rules.removeMarginBufferPpm,
        rules.minRemoveMarginBufferQuote,
        toSdkIntegratorFees(rules.integrator),
        toSdkFreshness(rules.freshness)
    );

export const toSdkMarkPrice = (mark: PerpsMarkPrice): SdkPerpsMarkPrice =>
    new (chainkit().PerpsMarkPrice)(mark.price, mark.observedAtUnixMs);

export const toSdkBookSlice = (book: PerpsBookSlice): SdkPerpsBookSlice => {
    const { PerpsBookLevel, PerpsBookSlice: Slice } = chainkit();
    return new Slice(
        book.side,
        book.levels.map(level => new PerpsBookLevel(level.price, level.baseAmount)),
        book.truncatedAtCoverage,
        book.requestedCoverageQuote,
        book.requestedCoverageBaseAmount ?? null
    );
};

export const toSdkMarketSnapshot = (
    snapshot: PerpetualMarketSnapshot
): SdkPerpetualMarketSnapshot =>
    new (chainkit().PerpetualMarketSnapshot)(
        snapshot.snapshotId,
        snapshot.marketId,
        snapshot.environment,
        snapshot.receivedAtUnixMs,
        snapshot.sourceUpdatedAtUnixMs ?? null,
        snapshot.book ? toSdkBookSlice(snapshot.book) : null,
        snapshot.mark ? toSdkMarkPrice(snapshot.mark) : null
    );

export const toSdkPositionState = (position: PerpsPositionState): SdkPerpsPositionState => {
    const { Companion } = chainkit().PerpsPositionState;
    if (position.kind === 'KnownFlat') return Companion.flat();
    return Companion.present(
        position.positionId,
        position.side,
        position.baseAmount,
        position.entryPrice,
        position.allocatedMarginQuote,
        position.liquidationPrice ?? null
    );
};

export const toSdkMarginSettings = (settings: PerpsMarginSettings): SdkPerpsMarginSettings => {
    const { Companion } = chainkit().PerpsMarginSettings;
    return settings.kind === 'Known'
        ? Companion.known(settings.mode, settings.initialMarginBps)
        : Companion.unknown();
};

export const toSdkRestingOrder = (order: PerpsRestingOrder): SdkPerpsRestingOrder =>
    new (chainkit().PerpsRestingOrder)(
        order.orderIndex,
        order.clientOrderIndex ?? null,
        order.side,
        order.category,
        order.orderType,
        order.status,
        order.reduceOnly,
        order.positionTied,
        order.remainingBaseAmount,
        order.limitPrice ?? null,
        order.triggerPrice ?? null,
        order.expiryUnixMs ?? null
    );

export const toSdkAccountSnapshot = (
    snapshot: PerpetualAccountSnapshot
): SdkPerpetualAccountSnapshot =>
    new (chainkit().PerpetualAccountSnapshot)(
        snapshot.scope,
        snapshot.marketId,
        toSdkFreshness(snapshot.freshness),
        snapshot.incompleteReason ?? null,
        snapshot.openEnabled,
        snapshot.availableBalanceQuote,
        toSdkPositionState(snapshot.position),
        snapshot.restingOrders.map(toSdkRestingOrder),
        toSdkMarginSettings(snapshot.marginSettings)
    );
