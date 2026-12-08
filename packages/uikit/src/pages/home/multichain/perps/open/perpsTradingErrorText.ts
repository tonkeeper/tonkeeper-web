import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    PerpsTradingError,
    PerpsTradingErrorKind
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';

const ERROR_KEYS: Partial<Record<PerpsTradingErrorKind, string>> = {
    offline: 'perps_error_offline',
    timeout: 'perps_error_timeout',
    rateLimited: 'perps_error_rate_limited',
    serverUnavailable: 'perps_error_server_unavailable',
    serverRejected: 'perps_error_server_rejected',
    authExpired: 'perps_error_auth_expired',
    credentialsRevoked: 'perps_error_credentials_revoked',
    activationRequired: 'perps_error_activation_required',
    regionUnavailable: 'perps_error_region_unavailable',
    tradingUnavailable: 'perps_error_trading_unavailable',
    invalidAmount: 'perps_error_invalid_amount',
    conflictingPosition: 'perps_error_conflicting_position',
    exceedsPosition: 'perps_error_exceeds_position',
    insufficientBalance: 'perps_error_insufficient_balance',
    insufficientLiquidity: 'perps_error_insufficient_liquidity',
    slippageExceeded: 'perps_error_insufficient_liquidity',
    positionNotFound: 'perps_error_position_not_found',
    orderNotFound: 'perps_error_order_not_found',
    orderFilledBeforeCancel: 'perps_error_order_filled_before_cancel',
    operationInProgress: 'perps_error_operation_in_progress',
    immediateLiquidationRisk: 'perps_error_immediate_liquidation_risk',
    stalePreparedTransaction: 'perps_error_stale_inputs',
    deviceClockSkew: 'perps_error_wrong_device_time',
    serverTimeUnknown: 'perps_error_server_unavailable',
    submitUnknown: 'perps_error_submit_unknown'
};

/**
 * What a trade failure tells the user, as the apps word it. A closed password
 * prompt says nothing; every other kind without its own text is `fallback`,
 * or the generic one.
 */
export const perpsTradingErrorText = (
    kind: PerpsTradingErrorKind,
    t: (key: string) => string,
    fallback?: string
): string | undefined => {
    if (kind === 'activationCanceled' || kind === 'nothingToChange') return undefined;
    const key = ERROR_KEYS[kind];
    return key ? t(key) : fallback ?? t('perps_error_generic');
};

/** `perpsTradingErrorText` for a failure that carries more than its kind: two TP/SL orders are named. */
export const perpsTradingFailureText = (
    error: PerpsTradingError,
    t: (key: string, options?: Record<string, string>) => string,
    fallback?: string
): string | undefined => {
    const orders = error.triggerOrders ?? [];
    if (error.kind === 'duplicateTriggerOrders' && orders.length > 0) {
        return t('perps_error_duplicate_trigger_orders', {
            kind: t(
                orders[0].kind === 'takeProfit' ? 'perps_auto_close_tp' : 'perps_auto_close_sl'
            ),
            orders: orders.map(order => formatPerpsPrice(order.triggerPrice)).join(', ')
        });
    }
    return perpsTradingErrorText(error.kind, t, fallback);
};
