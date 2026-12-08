import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { PerpsWithdrawQuoteError } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawQuote';
import { PerpsWithdrawServiceError } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawService';
import { PerpsApiError } from '@tonkeeper/core/dist/service/perps/perpsApi';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';

import { useTranslation } from '../../../../../hooks/translation';

/** The least Lighter pays out, in USDC. */
export const PERPS_MINIMUM_WITHDRAWAL_USD = '1';

/**
 * What a refused quote or a failed withdrawal says to the user, `fallback`
 * for a failure with nothing to name. `undefined` where the user already
 * knows, as for a closed password prompt.
 */
export const perpsWithdrawErrorText = (
    error: unknown,
    t: ReturnType<typeof useTranslation>['t'],
    fallback: string
): string | undefined => {
    if (
        error instanceof UserCancelledError ||
        (error as Error)?.message === 'Cancel auth request' ||
        (error instanceof PerpsTradingError && error.kind === 'activationCanceled')
    ) {
        return undefined;
    }
    if (error instanceof PerpsWithdrawServiceError) {
        switch (error.kind) {
            case 'belowMinimum':
                return t('perps_withdraw_minimum', { amount: PERPS_MINIMUM_WITHDRAWAL_USD });
            case 'insufficientBalance':
                return t('perps_open_insufficient_funds');
            case 'inFlight':
            case 'paymentInProgress':
                return t('perps_withdraw_in_flight');
            case 'quoteExpired':
                return t('perps_deposit_quote_expired');
            case 'noRelayAccount':
                return t('perps_error_server_unavailable');
            case 'notSent':
                return t('perps_withdraw_not_sent');
            case 'rateLimited':
                return t('perps_withdraw_rate_limited');
            default:
                return fallback;
        }
    }
    if (error instanceof PerpsWithdrawQuoteError) {
        return error.kind === 'expired'
            ? t('perps_deposit_quote_expired')
            : t('multichain_swap_quote_unavailable');
    }
    if (error instanceof PerpsApiError) {
        if (error.isWithdrawalRateLimited) return t('perps_withdraw_rate_limited');
        if (error.code === 'region_restricted') return t('perps_region_unavailable');
        if (error.isTransport || (error.httpStatus ?? 0) >= 500) {
            return t('perps_error_server_unavailable');
        }
    }
    return fallback;
};
