import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import IcTrayArrowUp28 from '../../../../../icons/components/IcTrayArrowUp28';
import { MultichainHistoryRowShell } from '../../history/MultichainHistoryRowShell';

/** A withdrawal on its way, under the Perps balance: what left it and where it goes. */
export const PerpsPendingWithdrawRow: FC<{
    /** What left the perps balance, formatted. */
    amount: string;
    /** The recipient, shortened. */
    recipient: string;
    onClick?: () => void;
}> = ({ amount, recipient, onClick }) => {
    const { t } = useTranslation();
    return (
        <MultichainHistoryRowShell
            icon={<IcTrayArrowUp28 className="size-7" />}
            isPending
            grouped
            onClick={onClick}
            leftLines={[
                { content: t('perps_withdraw'), className: 'text-label1 text-textPrimary' },
                { content: recipient, className: 'text-body2 text-textSecondary' }
            ]}
            rightLines={[
                { content: amount, className: 'text-label1 text-textPrimary' },
                { content: t('perps_withdraw_pending'), className: 'text-body2 text-textSecondary' }
            ]}
        />
    );
};
