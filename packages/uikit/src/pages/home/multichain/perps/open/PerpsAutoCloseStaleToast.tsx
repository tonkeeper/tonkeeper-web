import { FC, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { PerpsAutoCloseLeg } from '@tonkeeper/core/dist/service/perps/perpsAutoClose';

import { useTranslation } from '../../../../../hooks/translation';
import IcExclamationmarkCircle16 from '../../../../../icons/components/IcExclamationmarkCircle16';
import { Toast } from '../../../../../primitives';

const SHOWN_MS = 4000;

export type PerpsAutoCloseStale = PerpsAutoCloseLeg | 'both';

const TEXT: Record<PerpsAutoCloseStale, string> = {
    takeProfit: 'perps_confirm_tp_needs_update',
    stopLoss: 'perps_confirm_sl_needs_update',
    both: 'perps_confirm_auto_close_needs_update'
};

export const perpsAutoCloseStaleOf = (
    invalid: Record<PerpsAutoCloseLeg, boolean>
): PerpsAutoCloseStale | undefined =>
    invalid.takeProfit && invalid.stopLoss
        ? 'both'
        : invalid.takeProfit
        ? 'takeProfit'
        : invalid.stopLoss
        ? 'stopLoss'
        : undefined;

/**
 * Says over the top of the screen which Auto Close trigger needs an update,
 * once each time that changes. Nothing is said while `paused`; a trigger set
 * right again takes the toast away.
 */
export const PerpsAutoCloseStaleToast: FC<{ stale?: PerpsAutoCloseStale; paused?: boolean }> = ({
    stale,
    paused
}) => {
    const { t } = useTranslation();
    const announced = useRef<PerpsAutoCloseStale>();
    const [shown, setShown] = useState<PerpsAutoCloseStale>();

    useEffect(() => {
        if (paused || stale === announced.current) return;
        announced.current = stale;
        setShown(stale);
    }, [stale, paused]);

    useEffect(() => {
        if (!shown) return undefined;
        const handle = window.setTimeout(() => setShown(undefined), SHOWN_MS);
        return () => window.clearTimeout(handle);
    }, [shown]);

    if (!shown) return null;
    // Over the open confirm sheet, which sits in its own portal at z-50.
    return createPortal(
        <div className="pointer-events-none fixed left-1/2 top-6 z-[60] -translate-x-1/2">
            <Toast
                text={t(TEXT[shown])}
                icon={<IcExclamationmarkCircle16 className="size-4 shrink-0 text-iconSecondary" />}
            />
        </div>,
        document.body
    );
};
