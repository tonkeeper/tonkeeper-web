import { FC } from 'react';

import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    MultichainPerpsActivityKind,
    perpsActivityKind,
    perpsMetaOf
} from '@tonkeeper/core/dist/service/multichainPerpsActivity';

import { useTranslation } from '../../../../hooks/translation';
import IcExclamationmarkCircle16 from '../../../../icons/components/IcExclamationmarkCircle16';
import IcFire28 from '../../../../icons/components/IcFire28';
import IcLock28 from '../../../../icons/components/IcLock28';
import IcOpenLock28 from '../../../../icons/components/IcOpenLock28';
import IcTrayArrowDown28 from '../../../../icons/components/IcTrayArrowDown28';
import IcTrayArrowUp28 from '../../../../icons/components/IcTrayArrowUp28';
import { formatHistoryTimestamp } from './multichain-history-utils';
import { HistoryRowCell, MultichainHistoryRowShell } from './MultichainHistoryRowShell';
import {
    perpsAmountColor,
    perpsRowAmount,
    perpsTitleKey,
    perpsWithdrawalReceived,
    PerpsRowAmount
} from './perps-history-row-utils';

const KIND_ICON: Record<MultichainPerpsActivityKind, FC<{ className?: string }>> = {
    opened: IcOpenLock28,
    increased: IcOpenLock28,
    reduced: IcLock28,
    closed: IcLock28,
    take_profit: IcLock28,
    stop_loss: IcLock28,
    liquidated: IcFire28,
    deposit: IcTrayArrowDown28,
    withdrawal: IcTrayArrowUp28
};

/** A history row for the `perps.*` kinds: positions, deposits and withdrawals. */
export const PerpsHistoryRow: FC<{
    activity: MultichainActivity;
    onClick?: () => void;
    grouped?: boolean;
    /** Always show the date — for rows with no date-group header above them. */
    withDate?: boolean;
}> = ({ activity, onClick, grouped = false, withDate = false }) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const kind = perpsActivityKind(activity) ?? 'closed';
    const { side, symbol } = perpsMetaOf(activity);
    const isFailed = activity.status === 'failed' || activity.status === 'dropped';
    const isPending = activity.status === 'pending';

    const subtitle =
        kind === 'deposit'
            ? t('multichain_history_perps_to_perps')
            : kind === 'withdrawal'
            ? t('multichain_history_perps_from_perps')
            : symbol && t('multichain_history_perps_subtitle', { symbol });

    const leftLines: HistoryRowCell[] = [
        { content: t(perpsTitleKey(kind, side)), className: 'text-label1 text-textPrimary' }
    ];
    if (subtitle) leftLines.push({ content: subtitle, className: 'text-body2 text-textSecondary' });
    if (isFailed) {
        leftLines.push({
            content: t('multichain_history_failed'),
            className: 'text-body2 text-accentOrange'
        });
    } else if (isPending) {
        leftLines.push({
            content: t('multichain_history_pending'),
            className: 'text-body2 text-textTertiary'
        });
    }

    const amountLine = (amount: PerpsRowAmount): HistoryRowCell => ({
        className: 'text-label1',
        content: (
            <>
                <span className={perpsAmountColor(activity, kind, amount.tone)}>{amount.text}</span>
                {amount.chain && <span className="text-textSecondary"> {amount.chain}</span>}
            </>
        )
    });
    const rightLines: HistoryRowCell[] = [];
    const amount = perpsRowAmount(activity, kind);
    if (amount) rightLines.push(amountLine(amount));
    const received = perpsWithdrawalReceived(activity, kind);
    if (received) rightLines.push(amountLine(received));
    rightLines.push({
        content: formatHistoryTimestamp(language, activity.blockTimeMs, new Date(), withDate),
        className: 'text-body2 text-textSecondary'
    });

    const Icon = isFailed ? IcExclamationmarkCircle16 : KIND_ICON[kind];

    return (
        <MultichainHistoryRowShell
            icon={<Icon className="size-7" />}
            isPending={isPending}
            leftLines={leftLines}
            rightLines={rightLines}
            onClick={onClick}
            grouped={grouped}
        />
    );
};
