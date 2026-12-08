import type { Integrator, Market, OrderSide, PositionSide } from '../../../perpsApiGenerated';
import type { PerpsSignedMarket } from '../perpsSecurityConfig';
import type {
    PerpsFreshnessPolicy,
    PerpsIntegratorFees,
    PerpsMarketRules,
    PerpsSide
} from './perpsPlannerModels';
import { PerpsScaled, feePpm, parseOptional, parseRequired, toInt64 } from './perpsScaled';
import { PERPS_MAX_DEVICE_SKEW_MS } from './perpsServerClock';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsTradeSide } from './perpsTradingModels';

/** chain-kit's `LighterConstants`, which its JS build does not export. */
export const LighterConstants = {
    CrossMargin: 0,
    IsolatedMargin: 1,
    MinClientOrderIndex: 1n,
    MaxClientOrderIndex: (1n << 48n) - 1n,
    MaxTimestamp: (1n << 48n) - 1n,
    TxTypeL2UpdateLeverage: 20,
    NilOrderBaseAmount: 0n
} as const;

export const PERPS_LEVERAGE_STEP_ID = 'leverage';

export const quoteAsset = 'USDC';
export const venue = 'lighter';
/** Journal keys, nonce lanes and planner scopes carry it, so a stored operation is found only under the same spelling. */
export const PERPS_ENVIRONMENT = 'mainnet';

// Product defaults copied from the custodial perps reference client; update them with that reference.
export const priceSlippagePpm = 10000n;
export const tpslPriceSlippagePpm = 30000n;
export const tpslBufferPpm = 2000n;
export const removeMarginBufferPpm = 100n;
export const minRemoveMarginBufferUsd = '0.01';
export const minAdjustMarginUsd = '1';

const maxDeviceSkewMs = BigInt(PERPS_MAX_DEVICE_SKEW_MS);

export const freshnessPolicy = (): PerpsFreshnessPolicy => ({
    maxRulesAgeUnixMs: 60000n,
    maxAccountSnapshotAgeUnixMs: 60000n,
    maxMarketSnapshotAgeUnixMs: maxDeviceSkewMs,
    maxMarkAgeUnixMs: 60000n,
    maxTriggerMarkAgeUnixMs: 15000n,
    maxFutureSkewUnixMs: maxDeviceSkewMs,
    planLifetimeUnixMs: 120_000n
});

export const nowUnixMs = (): bigint => BigInt(Date.now());

export const slippagePpm = (fraction: number): bigint => {
    if (!Number.isFinite(fraction)) {
        throw new PerpsTradingError('validation', `slippage is not representable: ${fraction}`);
    }
    return BigInt(Math.round(fraction * 1_000_000));
};

/**
 * Rounds the margin fraction up, never down: rounding down would hand back more
 * leverage than was asked for and move the liquidation price closer than reviewed.
 * Reading a venue leverage back uses the same direction so a setting we wrote
 * compares equal to what the venue reports.
 */
export const initialMarginBps = (leverage: number): number => {
    const bps = Math.ceil(10000 / Math.max(leverage, 1));
    return Math.min(Math.max(bps, 1), 10000);
};

export const positionId = (marketId: bigint): string => `${marketId}`;

export const tkPositionId = (marketId: bigint | number): string => `${venue}:${marketId}`;

/** The planner side of a screen or tk-perps side; a side the service left out is refused. */
export const side = (value: PerpsTradeSide | PositionSide | OrderSide | undefined): PerpsSide => {
    switch (value) {
        case 'long':
            return 'Long';
        case 'short':
            return 'Short';
        default:
            throw new PerpsTradingError('validation', 'side is missing');
    }
};

/** Takes the SDK's side strings as they come back on reviews and signed steps. */
export const tradeSide = (value: PerpsSide | string): PerpsTradeSide =>
    value === 'Short' ? 'short' : 'long';

export const bookSide = (value: PerpsSide): 'buy' | 'sell' => (value === 'Short' ? 'sell' : 'buy');

const int32 = (value: number, field: string): number => {
    if (!Number.isInteger(value)) {
        throw new PerpsTradingError('validation', `${field} is not an integer`);
    }
    return value;
};

/**
 * Scale, minimums and leverage come from the market's signed entry, which
 * `perpsSignedMarket` matched against the served market first.
 */
export const rules = (args: {
    market: Market;
    signed: PerpsSignedMarket;
    environment: string;
    receivedAtUnixMs: bigint;
    integrator: Integrator;
}): PerpsMarketRules => {
    const { market, signed } = args;
    const marketId = BigInt(signed.marketId);
    const { priceDecimals, quoteDecimals } = signed;
    const baseDecimals = signed.sizeDecimals;
    if (!market.status) {
        throw new PerpsTradingError('validation', 'market status is missing');
    }
    if (market.maintenanceMarginFraction === undefined) {
        throw new PerpsTradingError('validation', 'maintenance_margin_fraction is missing');
    }
    const maintenance = int32(market.maintenanceMarginFraction, 'maintenance_margin_fraction');
    // Derived through the same formula that encodes a chosen leverage, so the
    // two cannot disagree at the boundary.
    const venueFloor = initialMarginBps(signed.maxLeverage);
    const minInitial = Math.max(venueFloor, maintenance + 1);
    const maxInitial = 10000;
    return {
        scopeEnvironment: args.environment,
        marketId,
        quoteAsset: market.quoteAsset ?? quoteAsset,
        tradingStatus: market.status,
        scale: { priceDecimals, baseDecimals, quoteDecimals },
        priceTick: parseRequired(market.tickSize, priceDecimals, 'tick_size', 'up'),
        baseStep: parseRequired(market.stepSize, baseDecimals, 'step_size', 'up'),
        minBaseAmount: parseRequired(signed.minBaseAmount, baseDecimals, 'min_base_amount', 'up'),
        maxBaseAmount: parseOptional(market.maxSizeBase, baseDecimals, 'down'),
        minNotionalQuote: parseOptional(signed.minQuoteAmount, quoteDecimals, 'up'),
        maxNotionalQuote: parseOptional(market.maxSizeQuote, quoteDecimals, 'down'),
        makerFeePpm: feePpm(market.makerFeePct, 'maker_fee_pct'),
        takerFeePpm: feePpm(market.takerFeePct, 'taker_fee_pct'),
        minInitialMarginBps: minInitial,
        maxInitialMarginBps: Math.max(maxInitial, minInitial),
        maintenanceMarginBps: maintenance,
        closeoutMarginBps:
            market.closeoutMarginFraction === undefined
                ? undefined
                : int32(market.closeoutMarginFraction, 'closeout_margin_fraction'),
        priceSlippagePpm,
        tpslPriceSlippagePpm,
        tpslBufferPpm,
        minAdjustMarginQuote: PerpsScaled.parse(minAdjustMarginUsd, quoteDecimals, 'up'),
        removeMarginBufferPpm,
        minRemoveMarginBufferQuote: PerpsScaled.parse(
            minRemoveMarginBufferUsd,
            quoteDecimals,
            'up'
        ),
        integrator: integratorFees(args.integrator),
        freshness: { receivedAtUnixMs: args.receivedAtUnixMs }
    };
};

const noFees = { takerFeePpm: 0n, makerFeePpm: 0n };

export const PERPS_INTEGRATOR_FEES_NONE: PerpsIntegratorFees = {
    accountIndex: 0n,
    open: noFees,
    close: noFees,
    takeProfit: noFees,
    stopLoss: noFees
};

/** The planner receives the account and per-order rates from the backend. */
export const integratorFees = (integrator: Integrator): PerpsIntegratorFees => {
    if (integrator.integratorAccountIndex === 0) return PERPS_INTEGRATOR_FEES_NONE;
    const rates = {
        takerFeePpm: toInt64(integrator.integratorTakerFee, 'integrator_taker_fee'),
        makerFeePpm: toInt64(integrator.integratorMakerFee, 'integrator_maker_fee')
    };
    return {
        accountIndex: toInt64(integrator.integratorAccountIndex, 'integrator_account_index'),
        open: rates,
        close: rates,
        takeProfit: rates,
        stopLoss: rates
    };
};
