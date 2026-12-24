import { useCallback, useEffect, useRef, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    balanceBucketOf,
    perpsCanReachMinimum,
    perpsOrderFormClosedState
} from '@tonkeeper/core/dist/analytics/perps';
import { perpsMarketAssetId } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { useAnalyticsTrack } from '../../../../../hooks/analytics';
import { PerpsBalanceRowState } from '../../../../../hooks/analytics/perps';
import { PerpsOpenFormSnapshot } from './PerpsOpenFormScreen';

/** How long a rejected input has to stay before it is reported. */
const ERROR_SETTLE_MS = 500;

/**
 * The order form's events: `perps_order_form_error` once per rejected input the user stopped
 * on, and `closed` for a form left without going to the confirmation. The duration counts from
 * the mount of the caller, which is the opening of the form.
 */
export const usePerpsOrderFormReports = (args: {
    marketId: number;
    side: 'long' | 'short';
    leverage: number;
    limitPrice: string | undefined;
    available: BigNumber | undefined;
    minimumMargin: BigNumber;
    /** False while the top-up stands in for the form, which opens again empty. */
    formShown: boolean;
}) => {
    const { marketId, side, leverage, limitPrice, available, minimumMargin, formShown } = args;
    const track = useAnalyticsTrack();
    const openedAt = useRef(Date.now());
    const closedSent = useRef(false);
    const [snapshot, setSnapshot] = useState<PerpsOpenFormSnapshot>();
    const current = formShown ? snapshot : undefined;

    useEffect(() => {
        if (!formShown) setSnapshot(undefined);
    }, [formShown]);

    const fields = {
        side,
        asset: perpsMarketAssetId(marketId),
        order_type: limitPrice === undefined ? ('market' as const) : ('limit' as const)
    };
    const errorType = current?.errorType;
    // A moving market price alone does not restart the wait.
    const errorKey = errorType && `${current?.typed}|${leverage}|${limitPrice ?? ''}|${errorType}`;
    const latest = useRef({ current, available, minimumMargin, fields, leverage });
    latest.current = { current, available, minimumMargin, fields, leverage };

    useEffect(() => {
        if (!errorKey) return undefined;
        const handle = window.setTimeout(() => {
            const form = latest.current;
            if (!form.current?.errorType) return;
            void track({
                eventName: 'perps_order_form_error',
                ...form.fields,
                leverage: form.leverage,
                error_type: form.current.errorType,
                margin_bucket: balanceBucketOf(form.current.margin.toNumber()),
                perps_balance_bucket: form.available && balanceBucketOf(form.available.toNumber()),
                can_reach_minimum:
                    form.current.errorType === 'below_minimum'
                        ? perpsCanReachMinimum(form.available, form.minimumMargin)
                        : undefined
            });
        }, ERROR_SETTLE_MS);
        return () => window.clearTimeout(handle);
    }, [errorKey, track]);

    const closed = useCallback(() => {
        if (closedSent.current) return;
        closedSent.current = true;
        const { current: form, fields: common } = latest.current;
        const lastState = perpsOrderFormClosedState({
            errorType: form?.errorType,
            hasMargin: !!form?.margin.gt(0),
            canReview: !!form?.canReview
        });
        void track({
            eventName: 'perps_order_form_closed',
            ...common,
            leverage: latest.current.leverage,
            last_state: lastState,
            margin_bucket: form?.margin.gt(0) ? balanceBucketOf(form.margin.toNumber()) : undefined,
            max_selected: form?.isMax,
            duration_ms: Math.max(0, Math.round(Date.now() - openedAt.current))
        });
    }, [track]);

    /** What the balance row shows, for the top-up opened from it. */
    const balanceRowState = (): PerpsBalanceRowState | undefined =>
        errorType ?? (available === undefined ? undefined : 'balance');

    return { onSnapshot: setSnapshot, closed, balanceRowState };
};
