import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { getMultichainWalletActivities } from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    PerpsEventNotice,
    PerpsEventNoticeLedger,
    PerpsOwnFill
} from '@tonkeeper/core/dist/service/perps/perpsEventNotices';
import { PerpsPendingTradingAction } from '@tonkeeper/core/dist/service/perps/trading/perpsPendingModels';

import { useAppSdk } from '../../hooks/appSdk';
import { QueryKey } from '../../libs/queryKey';
import { useActiveAccount } from '../wallet';
import { usePerpsAccount } from './usePerpsAccount';

const POLL_MS = 15_000;
const FEED_PAGE = 20;

/** Longer than any fill takes to reach the feed. */
const OWN_FILL_KEPT_MS = 10 * 60_000;

let ownFills: readonly PerpsOwnFill[] = [];

/**
 * Remembers a trade sent from this app that fills at once: the status toast
 * already reports it, so its feed row must not come back as a notice.
 */
export const notePerpsOwnFill = (pending: PerpsPendingTradingAction): void => {
    const { payload } = pending;
    const fillsAtOnce =
        (payload.kind === 'open' && payload.limitPrice === undefined) ||
        (payload.kind === 'sizeChange' && payload.change.direction === 'add');
    if (!fillsAtOnce) return;
    ownFills = [
        ...ownFills.filter(own => pending.createdAtMillis - own.sentAtMillis < OWN_FILL_KEPT_MS),
        { marketId: pending.marketId, sentAtMillis: pending.createdAtMillis }
    ];
};

/**
 * What the venue did to the active wallet's perps account without a confirm
 * here: a limit order filled, a TP or SL executed, a position liquidated.
 * The wallet's activity feed is read while the app is on screen; each row is
 * reported once, oldest first, and `next` moves on to the following one.
 */
export const usePerpsEventNotices = (): {
    notice: PerpsEventNotice | undefined;
    next: () => void;
} => {
    const sdk = useAppSdk();
    const credentials = multichainApiWalletCredentials(useActiveAccount());
    const { data: account } = usePerpsAccount();
    const walletId = credentials?.walletId;
    const [queue, setQueue] = useState<readonly PerpsEventNotice[]>([]);

    useEffect(() => setQueue([]), [walletId]);

    useQuery<PerpsEventNotice[], Error>(
        [QueryKey.perpsEventNotices, walletId],
        async () => {
            const page = await getMultichainWalletActivities({
                walletId: credentials!.walletId,
                walletAuthKey: credentials!.walletAuthKey,
                activityType: 'perps',
                showPerps: true,
                limit: FEED_PAGE
            });
            return new PerpsEventNoticeLedger(sdk.storage, credentials!.walletId).admit(
                page.activities,
                { nowMillis: Date.now(), ownFills }
            );
        },
        {
            enabled: credentials !== undefined && account?.kind === 'active',
            refetchInterval: POLL_MS,
            refetchIntervalInBackground: false,
            retry: false,
            onSuccess: notices => {
                if (notices.length > 0) setQueue(current => [...current, ...notices]);
            }
        }
    );

    const next = useCallback(() => setQueue(current => current.slice(1)), []);
    return { notice: queue[0], next };
};
