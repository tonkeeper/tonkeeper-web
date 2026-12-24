import { FC, useEffect } from 'react';

import {
    PERPS_WITHDRAW_RESIGN_REQUIRED,
    PerpsPendingWithdrawal,
    withdrawalIsClosed
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawJournal';

import { useTranslation } from '../../../../../hooks/translation';
import IcCheckmarkCircle16 from '../../../../../icons/components/IcCheckmarkCircle16';
import { Toast } from '../../../../../primitives';
import { usePerpsWithdrawals } from '../../../../../state/perps/usePerpsWithdraw';

const OUTCOME_SHOWN_MS = 4000;

type Outcome = 'confirmed' | 'failed';

const outcomeOf = (withdrawal: PerpsPendingWithdrawal): Outcome | undefined => {
    if (withdrawal.stage === 'settled') return 'confirmed';
    if (
        withdrawal.stage === 'rejected' &&
        withdrawal.failureReason !== PERPS_WITHDRAW_RESIGN_REQUIRED
    ) {
        return 'failed';
    }
    return undefined;
};

/**
 * Reports how a withdrawal ended, once and for a few seconds, wherever the
 * user is: it keeps the withdrawals followed while one is on its way. A
 * withdrawal nobody could confirm, and one the user was already told was not
 * sent, end in silence.
 */
export const PerpsWithdrawOutcomeNotice: FC = () => {
    const { t } = useTranslation();
    const { withdrawals, markSeen } = usePerpsWithdrawals();
    const ended = withdrawals.find(w => withdrawalIsClosed(w) && w.seenAtMillis === undefined);
    const endedId = ended?.operationId;
    const outcome = ended && outcomeOf(ended);

    useEffect(() => {
        if (!endedId) return undefined;
        if (!outcome) {
            markSeen(endedId);
            return undefined;
        }
        const handle = window.setTimeout(() => markSeen(endedId), OUTCOME_SHOWN_MS);
        return () => window.clearTimeout(handle);
        // One notice per withdrawal: the id alone decides when it is due.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [endedId]);

    if (!outcome) return null;
    return (
        <div className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center">
            {outcome === 'confirmed' ? (
                <Toast
                    text={t('perps_withdraw_status_confirmed')}
                    icon={<IcCheckmarkCircle16 className="size-4 shrink-0 text-accentGreen" />}
                />
            ) : (
                <Toast text={t('perps_withdraw_status_failed')} size="medium" />
            )}
        </div>
    );
};
