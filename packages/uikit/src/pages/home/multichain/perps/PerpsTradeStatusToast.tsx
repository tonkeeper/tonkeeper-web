import { FC } from 'react';

import IcCheckmarkCircle16 from '../../../../icons/components/IcCheckmarkCircle16';
import { Toast } from '../../../../primitives';
import { PerpsTradeStatus, usePerpsTradeStatus } from '../../../../state/perps/perpsTradeStatus';

/** The toast itself, over the top of the page. */
export const PerpsTradeStatusToastView: FC<{ status: PerpsTradeStatus }> = ({ status }) => (
    <div className="pointer-events-none fixed left-1/2 top-6 z-50 -translate-x-1/2">
        {status.phase === 'pending' ? (
            <Toast text={status.text} loading />
        ) : status.phase === 'done' ? (
            <Toast
                text={status.text}
                icon={<IcCheckmarkCircle16 className="size-4 shrink-0 text-accentGreen" />}
            />
        ) : (
            <Toast text={status.text} size="medium" />
        )}
    </div>
);

/** What the latest order sent from Perps is doing, while it settles and briefly after. */
export const PerpsTradeStatusToast: FC = () => {
    const status = usePerpsTradeStatus();
    return status ? <PerpsTradeStatusToastView status={status} /> : null;
};
