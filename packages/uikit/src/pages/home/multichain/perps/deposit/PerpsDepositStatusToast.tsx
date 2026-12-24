import { FC, useEffect } from 'react';

import {
    depositIsInFlight,
    PerpsPendingDeposit
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingJournal';

import { useTranslation } from '../../../../../hooks/translation';
import IcCheckmarkCircle16 from '../../../../../icons/components/IcCheckmarkCircle16';
import { Toast } from '../../../../../primitives';
import { usePerpsDeposits } from '../../../../../state/perps/usePerpsDeposit';

export type PerpsDepositToastStatus = 'adding' | 'deposited' | 'failed' | 'refunded';

const OUTCOME_SHOWN_MS = 4000;

/** The toast itself, over the top of the page. */
export const PerpsDepositStatusToastView: FC<{ status: PerpsDepositToastStatus }> = ({
    status
}) => {
    const { t } = useTranslation();
    return (
        <div className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center">
            {status === 'adding' ? (
                <Toast text={t('perps_deposit_adding_funds')} loading />
            ) : status === 'deposited' ? (
                <Toast
                    text={t('perps_deposit_funds_deposited')}
                    icon={<IcCheckmarkCircle16 className="size-4 shrink-0 text-accentGreen" />}
                />
            ) : (
                <Toast
                    text={t(
                        status === 'failed'
                            ? 'perps_deposit_status_failed'
                            : 'perps_deposit_status_refunded'
                    )}
                    size="medium"
                />
            )}
        </div>
    );
};

const outcomeOf = (deposit: PerpsPendingDeposit): PerpsDepositToastStatus | undefined => {
    if (deposit.seenAtMillis !== undefined) return undefined;
    if (deposit.stage === 'credited') return 'deposited';
    if (deposit.stage === 'failed' || deposit.stage === 'refunded') return deposit.stage;
    return undefined;
};

/**
 * What the wallet's deposits are doing. `outcome` tells how a deposit ended,
 * once and for a few seconds; a deposit the backend stopped watching without
 * a verdict is passed over in silence: that is not a failure to report.
 * `progress` says `Adding funds` while one is on its way and no outcome is
 * still to be told, so the two never cover each other.
 */
export const PerpsDepositStatusToast: FC<{
    deposits: readonly PerpsPendingDeposit[];
    show: 'outcome' | 'progress';
    onSeen: (operationId: string) => void;
}> = ({ deposits, show, onSeen }) => {
    const ended = deposits.find(deposit => outcomeOf(deposit) !== undefined);
    const unspoken = deposits.find(
        deposit => deposit.stage === 'unconfirmed' && deposit.seenAtMillis === undefined
    );
    const endedId = show === 'outcome' ? ended?.operationId : undefined;
    const unspokenId = show === 'outcome' ? unspoken?.operationId : undefined;

    useEffect(() => {
        if (!endedId) return undefined;
        const handle = window.setTimeout(() => onSeen(endedId), OUTCOME_SHOWN_MS);
        return () => window.clearTimeout(handle);
        // `onSeen` is the caller's own and need not be stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [endedId]);

    useEffect(() => {
        if (unspokenId) onSeen(unspokenId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unspokenId]);

    const status =
        show === 'outcome'
            ? ended && outcomeOf(ended)
            : !ended && deposits.some(depositIsInFlight)
            ? 'adding'
            : undefined;
    return status ? <PerpsDepositStatusToastView status={status} /> : null;
};

/**
 * How a deposit ended, wherever the user is: it keeps the deposits followed
 * while one is on its way.
 */
export const PerpsDepositOutcomeNotice: FC = () => {
    const { deposits, markSeen } = usePerpsDeposits();
    return <PerpsDepositStatusToast deposits={deposits} show="outcome" onSeen={markSeen} />;
};
