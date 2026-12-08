import type { PerpsStepOutcome, PerpsTradeFailure } from '@tonkeeper/chainkit';

import { FetchError, ResponseError } from '../../../perpsApiGenerated';
import { PerpsApiError, toPerpsApiError } from '../perpsApi';
import { PerpsTradeFailureError } from './perpsPlannerSdk';
import { PerpsTradingError, perpsTradingErrorFromApi } from './perpsTradingError';

/**
 * A planner refusal, by its `PerpsTradeError` entry. There is no auto-close
 * kind to name the refused leg, so an invalid auto-close is a validation
 * whose detail carries the leg the SDK named.
 */
export const perpsTradingErrorFromTradeFailure = (
    failure: Pick<PerpsTradeFailure, 'kind' | 'message' | 'field'>
): PerpsTradingError => {
    const { kind, message } = failure;
    switch (kind) {
        case 'ProtocolFailure':
            return new PerpsTradingError('protocolFailure', message);
        case 'InsufficientBalance':
            return new PerpsTradingError('insufficientBalance', message);
        case 'SlippageExceeded':
            return new PerpsTradingError('slippageExceeded', message);
        case 'InsufficientLiquidity':
        case 'NeedsMoreDepth':
            return new PerpsTradingError('insufficientLiquidity', message);
        case 'NoPosition':
            return new PerpsTradingError('positionNotFound', message);
        case 'OrderNotFound':
            return new PerpsTradingError('orderNotFound', message);
        case 'ConflictingPosition':
            return new PerpsTradingError('conflictingPosition', message);
        case 'ExceedsPosition':
            return new PerpsTradingError('exceedsPosition', message);
        case 'InvalidInput':
        case 'UnrepresentableValue':
            return new PerpsTradingError('invalidAmount', message);
        case 'MarginBelowRequirement':
            return new PerpsTradingError('immediateLiquidationRisk', message);
        case 'TradingDisabled':
        case 'UnsupportedMarket':
            return new PerpsTradingError('tradingUnavailable', message);
        case 'StaleInput':
        case 'PlanExpired':
        case 'PositionChanged':
        case 'UnusableSnapshot':
            return new PerpsTradingError('stalePreparedTransaction', message);
        case 'InvalidAutoClose':
            return new PerpsTradingError(
                'validation',
                `invalid auto-close${failure.field ? ` (${failure.field})` : ''}: ${message}`
            );
        default:
            return new PerpsTradingError('validation', message);
    }
};

/** A host failure chain-kit carried back, by its `PerpsExecutionErrorKind` entry. */
export const perpsTradingErrorFromExecutionKind = (
    kind: string,
    message: string
): PerpsTradingError => {
    switch (kind) {
        case 'Offline':
            return new PerpsTradingError('offline', message);
        case 'Timeout':
            return new PerpsTradingError('timeout', message);
        case 'RateLimited':
            return new PerpsTradingError('rateLimited', message);
        case 'ServerUnavailable':
            return new PerpsTradingError('serverUnavailable', message);
        case 'ServerRejected':
            return new PerpsTradingError('serverRejected', message);
        case 'AuthExpired':
            return new PerpsTradingError('authExpired', message);
        case 'CredentialsRevoked':
            return new PerpsTradingError('credentialsRevoked', message);
        case 'ActivationRequired':
            return new PerpsTradingError('activationRequired', message);
        case 'ActivationCanceled':
            return new PerpsTradingError('activationCanceled', message);
        case 'RegionUnavailable':
            return new PerpsTradingError('regionUnavailable', message);
        case 'Validation':
            return new PerpsTradingError('validation', message);
        case 'NothingToChange':
            return new PerpsTradingError('nothingToChange', message);
        case 'InsufficientBalance':
            return new PerpsTradingError('insufficientBalance', message);
        case 'InsufficientLiquidity':
            return new PerpsTradingError('insufficientLiquidity', message);
        case 'PositionNotFound':
            return new PerpsTradingError('positionNotFound', message);
        case 'ImmediateLiquidationRisk':
            return new PerpsTradingError('immediateLiquidationRisk', message);
        case 'ProtocolFailure':
            return new PerpsTradingError('protocolFailure', message);
        case 'OperationInProgress':
            return new PerpsTradingError('operationInProgress', message);
        case 'StalePreparedTransaction':
            return new PerpsTradingError('stalePreparedTransaction', message);
        case 'SubmitUnknown':
            return new PerpsTradingError('submitUnknown', message);
        default:
            return new PerpsTradingError('unknown', message);
    }
};

/** `undefined` when the step was signed and sent. */
export const perpsStepOutcomeError = (outcome: PerpsStepOutcome): PerpsTradingError | undefined => {
    if (outcome.tradeError) return perpsTradingErrorFromTradeFailure(outcome.tradeError);
    if (outcome.executionError) {
        return perpsTradingErrorFromExecutionKind(
            outcome.executionError.kind,
            outcome.executionError.message
        );
    }
    if (!outcome.signedStep) {
        return new PerpsTradingError('protocolFailure', 'step outcome names no signed step');
    }
    return undefined;
};

/** Any failure of a trading call, in the terms the screens explain it in. */
export const toPerpsTradingError = async (e: unknown): Promise<PerpsTradingError> => {
    if (e instanceof PerpsTradingError) return e;
    if (e instanceof PerpsTradeFailureError) return perpsTradingErrorFromTradeFailure(e.failure);
    if (e instanceof PerpsApiError || e instanceof ResponseError || e instanceof FetchError) {
        return perpsTradingErrorFromApi(await toPerpsApiError(e));
    }
    return new PerpsTradingError('unknown', String(e), e);
};
