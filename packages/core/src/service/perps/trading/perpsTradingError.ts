import { PerpsApiError } from '../perpsApi';
import type { PerpsCancelledTrigger } from './perpsTradingModels';

/** What went wrong with a trade, in the terms the screens explain it in. */
export type PerpsTradingErrorKind =
    | 'offline'
    | 'timeout'
    | 'rateLimited'
    | 'serverUnavailable'
    | 'serverRejected'
    | 'authExpired'
    | 'credentialsRevoked'
    | 'activationRequired'
    | 'activationCanceled'
    | 'regionUnavailable'
    | 'tradingUnavailable'
    | 'validation'
    | 'invalidAmount'
    | 'conflictingPosition'
    | 'exceedsPosition'
    | 'nothingToChange'
    | 'insufficientBalance'
    | 'insufficientLiquidity'
    | 'slippageExceeded'
    | 'positionNotFound'
    | 'orderNotFound'
    | 'orderFilledBeforeCancel'
    | 'immediateLiquidationRisk'
    | 'protocolFailure'
    | 'operationInProgress'
    | 'stalePreparedTransaction'
    | 'duplicateTriggerOrders'
    | 'deviceClockSkew'
    /** The server time could not be learned, so no deadline can be signed. */
    | 'serverTimeUnknown'
    | 'submitUnknown'
    | 'unknown';

export class PerpsTradingError extends Error {
    /**
     * The TP/SL orders a `duplicateTriggerOrders` refusal found for one kind,
     * so the screen can name them.
     */
    constructor(
        readonly kind: PerpsTradingErrorKind,
        detail?: string,
        cause?: unknown,
        readonly triggerOrders?: readonly PerpsCancelledTrigger[]
    ) {
        super(detail ? `perps trading: ${kind}: ${detail}` : `perps trading: ${kind}`);
        this.name = 'PerpsTradingError';
        this.cause = cause;
    }
}

/**
 * The step may have reached the venue: it is reconciled, never sent again.
 * chain-kit treats the same kinds as ambiguous on its side.
 */
export const isAmbiguousPerpsError = (kind: PerpsTradingErrorKind): boolean =>
    kind === 'offline' ||
    kind === 'timeout' ||
    kind === 'serverUnavailable' ||
    kind === 'protocolFailure' ||
    kind === 'unknown';

/**
 * The service names the outcome twice: `details.reason` says what to do
 * about a refused submission, and the envelope's `code` classifies the
 * rest. The message is fixed per code, so nothing matches on it.
 */
export const perpsTradingErrorFromApi = (error: PerpsApiError): PerpsTradingError => {
    const kind = ((): PerpsTradingErrorKind => {
        if (error.isTransport) {
            const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
            return offline ? 'offline' : 'serverUnavailable';
        }
        if (error.httpStatus === 401) return 'authExpired';
        if (error.isConflict) return 'stalePreparedTransaction';
        switch (error.reason) {
            case 'resign_required':
            case 'order_gone':
                return 'stalePreparedTransaction';
            case 'invalid_transaction':
            case 'malformed_tx_info':
            case 'empty_batch':
            case 'foreign_account':
            case 'batch_not_accepted':
                return 'protocolFailure';
            case 'lighter_rejected':
            case 'no_ro_token':
            case 'integrator_not_approved':
                return 'serverRejected';
        }
        switch (error.code) {
            case 'validation_error':
                return 'validation';
            case 'conflict':
                return 'stalePreparedTransaction';
            case 'token_expired':
            case 'invalid_token':
            case 'wallet_auth_required':
            case 'wallet_auth_invalid':
                return 'authExpired';
            case 'token_revoked':
            case 'device_inactive':
                return 'credentialsRevoked';
            case 'wallet_forbidden':
                return 'regionUnavailable';
            case 'not_found':
                return 'positionNotFound';
            case 'upstream_unavailable':
            case 'auth_unavailable':
                return 'serverUnavailable';
        }
        if (error.httpStatus === 429) return 'rateLimited';
        if (error.httpStatus === 400) return 'validation';
        return 'serverUnavailable';
    })();
    return new PerpsTradingError(kind, error.code ?? error.message, error);
};

/**
 * The `PerpsExecutionErrorKind` entry chain-kit takes for a failure the
 * host reports. The execution kinds have no "market not tradable" and no
 * clock skew; those go as validation rather than borrow a false meaning.
 */
export const perpsExecutionErrorKind = (kind: PerpsTradingErrorKind): string => {
    switch (kind) {
        case 'offline':
            return 'Offline';
        case 'timeout':
            return 'Timeout';
        case 'rateLimited':
            return 'RateLimited';
        case 'serverUnavailable':
            return 'ServerUnavailable';
        case 'serverRejected':
            return 'ServerRejected';
        case 'authExpired':
            return 'AuthExpired';
        case 'credentialsRevoked':
            return 'CredentialsRevoked';
        case 'activationRequired':
            return 'ActivationRequired';
        case 'activationCanceled':
            return 'ActivationCanceled';
        case 'regionUnavailable':
            return 'RegionUnavailable';
        case 'nothingToChange':
            return 'NothingToChange';
        case 'insufficientBalance':
            return 'InsufficientBalance';
        case 'insufficientLiquidity':
        case 'slippageExceeded':
            return 'InsufficientLiquidity';
        case 'positionNotFound':
        case 'orderNotFound':
        case 'orderFilledBeforeCancel':
            return 'PositionNotFound';
        case 'immediateLiquidationRisk':
            return 'ImmediateLiquidationRisk';
        case 'protocolFailure':
            return 'ProtocolFailure';
        case 'operationInProgress':
            return 'OperationInProgress';
        case 'stalePreparedTransaction':
            return 'StalePreparedTransaction';
        case 'submitUnknown':
            return 'SubmitUnknown';
        case 'unknown':
            return 'Unknown';
        case 'tradingUnavailable':
        case 'validation':
        case 'invalidAmount':
        case 'conflictingPosition':
        case 'exceedsPosition':
        case 'deviceClockSkew':
        case 'serverTimeUnknown':
        case 'duplicateTriggerOrders':
            return 'Validation';
    }
};
