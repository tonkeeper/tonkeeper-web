import { FC, useEffect } from 'react';

import {
    PerpsEventNotice as PerpsEventNoticeModel,
    PerpsEventNoticeKind
} from '@tonkeeper/core/dist/service/perps/perpsEventNotices';

import { useTranslation } from '../../../../hooks/translation';
import IcCheckmarkCircle16 from '../../../../icons/components/IcCheckmarkCircle16';
import IcExclamationmarkCircle16 from '../../../../icons/components/IcExclamationmarkCircle16';
import { Toast } from '../../../../primitives';
import { usePerpsEventNotices } from '../../../../state/perps/perpsEventNotices';

const SHOWN_MS = 4000;

const VERB: Record<PerpsEventNoticeKind, string> = {
    orderFilled: 'perps_toast_order_filled',
    takeProfit: 'perps_toast_take_profit_executed',
    stopLoss: 'perps_toast_stop_loss_executed',
    liquidated: 'perps_toast_liquidated'
};

const noticeText = (
    notice: PerpsEventNoticeModel,
    t: ReturnType<typeof useTranslation>['t']
): string => {
    const verb = t(VERB[notice.kind]);
    if (!notice.symbol) return verb;
    const name = notice.side
        ? t(notice.side === 'long' ? 'perps_toast_long' : 'perps_toast_short', {
              symbol: notice.symbol
          })
        : notice.symbol;
    return `${verb} ${name}`;
};

/** The toast itself, over the top of the page. */
export const PerpsEventNoticeView: FC<{ kind: PerpsEventNoticeKind; text: string }> = ({
    kind,
    text
}) => (
    <div className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center">
        {kind === 'orderFilled' || kind === 'takeProfit' ? (
            <Toast
                text={text}
                icon={<IcCheckmarkCircle16 className="size-4 shrink-0 text-accentGreen" />}
            />
        ) : kind === 'liquidated' ? (
            <Toast
                text={text}
                icon={<IcExclamationmarkCircle16 className="size-4 shrink-0 text-accentRed" />}
            />
        ) : (
            <Toast text={text} size="medium" />
        )}
    </div>
);

/**
 * Reports, wherever the user is, what the venue did to a perps position
 * without a confirm in this app, one event at a time.
 */
export const PerpsEventNotice: FC = () => {
    const { t } = useTranslation();
    const { notice, next } = usePerpsEventNotices();
    const noticeId = notice?.id;

    useEffect(() => {
        if (!noticeId) return undefined;
        const handle = window.setTimeout(next, SHOWN_MS);
        return () => window.clearTimeout(handle);
    }, [noticeId, next]);

    if (!notice) return null;
    return <PerpsEventNoticeView kind={notice.kind} text={noticeText(notice, t)} />;
};
