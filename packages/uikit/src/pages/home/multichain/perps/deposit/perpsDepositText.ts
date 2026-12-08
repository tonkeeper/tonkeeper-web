import { PerpsDepositRefusal } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositQuoteService';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../../hooks/translation';

/**
 * What a refused quote says to the user. `undefined` for a quote that failed
 * or lapsed with nothing to name: the screen then says only that no quote
 * came.
 */
export const perpsDepositRefusalText = (
    refusal: PerpsDepositRefusal,
    t: ReturnType<typeof useTranslation>['t']
): string | undefined => {
    switch (refusal.kind) {
        case 'belowMinimum':
            return t('perps_deposit_minimum', { amount: formatPerpsUsd(refusal.usd) });
        case 'insufficientBalance':
            return t('staking_insufficient_balance');
        case 'accountCreationPending':
            return t('perps_deposit_account_creation_pending');
        case 'addressBlocked':
            return t('perps_deposit_address_blocked');
        case 'regionRestricted':
            return t('perps_region_unavailable');
        default:
            return undefined;
    }
};
