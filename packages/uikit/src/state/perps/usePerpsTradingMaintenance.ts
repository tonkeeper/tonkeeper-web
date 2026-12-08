import { useEffect } from 'react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';

import { placesPositionOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsPendingModels';
import { PerpsTradingService } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';

import { useTranslation } from '../../hooks/translation';
import { anyOfKeysParts, QueryKey } from '../../libs/queryKey';
import { dropPerpsChecksNotIn, watchPerpsUnresolvedOperation } from './perpsTradeStatus';
import { usePerpsPositions } from './usePerpsPositions';
import { usePerpsTrading } from './usePerpsTrading';

const RETRY_MS = [5_000, 15_000, 30_000, 60_000];
const UNRESOLVED_CHECK_MS = 10_000;

/**
 * Runs `task` until it answers `true`, waiting longer after each `false`;
 * stops when the caller unmounts.
 */
const untilSettled = (task: () => Promise<boolean>) => {
    let stopped = false;
    let timer: number | undefined;
    const attempt = async (failures: number) => {
        const settled = await task().catch(() => false);
        if (settled || stopped) return;
        timer = window.setTimeout(
            () => attempt(failures + 1),
            RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]
        );
    };
    attempt(0);
    return () => {
        stopped = true;
        window.clearTimeout(timer);
    };
};

const recovering = new WeakSet<PerpsTradingService>();

/**
 * Settles what the journal holds, again and again with growing pauses, until
 * it is empty: an interrupted operation, or the take profit and stop loss an
 * order owes once it fills. One loop per service; a second call while it runs
 * does nothing. Call it after every operation the journal took. Each pass
 * re-reads the positions and their take profit and stop loss: a pass can move
 * them to the fill's entry price, and an Auto Close edited from the old legs
 * would send them back.
 */
export const recoverPerpsJournal = (service: PerpsTradingService, client: QueryClient) => {
    if (recovering.has(service)) return;
    recovering.add(service);
    let failures = 0;
    const attempt = async () => {
        const empty = await service.recoverInterruptedOperations().catch(() => false);
        client.invalidateQueries(anyOfKeysParts(QueryKey.perpsPositions, QueryKey.perpsAccount));
        if (empty) {
            recovering.delete(service);
            return;
        }
        window.setTimeout(attempt, RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
    };
    attempt();
};

/**
 * Background upkeep of the wallet's trading while Perps is open: operations
 * cut short by a reload or a closed tab are settled from the journal, along
 * with the take profit and stop loss they still owe, and protection legs
 * near their 28-day expiry on the open positions are renewed.
 */
export const usePerpsTradingMaintenance = () => {
    const { service } = usePerpsTrading();
    const client = useQueryClient();
    const { data: positions } = usePerpsPositions();
    const marketIds = [...new Set((positions ?? []).map(position => position.marketId))]
        .sort((a, b) => a - b)
        .join(',');

    useEffect(() => {
        if (service) recoverPerpsJournal(service, client);
    }, [service, client]);

    // An operation whose send an earlier run cut short is shown as being
    // checked, so its outcome is told even after a reload.
    const { t } = useTranslation();
    useEffect(() => {
        if (!service) return undefined;
        const check = async () => {
            const pendings = await service.pendingOperations().catch(() => undefined);
            if (!pendings) return;
            dropPerpsChecksNotIn(new Set(pendings.map(pending => pending.operationId)));
            const unanswered = pendings.find(
                pending =>
                    pending.payload.kind !== 'autoCloseRebase' &&
                    (pending.signedSteps ?? []).some(
                        step => step.state === 'unknown' || step.state === 'sending'
                    )
            );
            if (!unanswered) return;
            watchPerpsUnresolvedOperation({
                operationId: unanswered.operationId,
                checkingText: t('perps_toast_checking_order'),
                doneText: t('perps_toast_order_confirmed'),
                notPlacedText: t('perps_toast_order_not_placed'),
                silentOnPartialFill: placesPositionOrder(unanswered.payload)
            });
        };
        check();
        const timer = window.setInterval(check, UNRESOLVED_CHECK_MS);
        return () => window.clearInterval(timer);
    }, [service, t]);

    useEffect(() => {
        if (!service || !marketIds) return undefined;
        const ids = marketIds.split(',').map(Number);
        return untilSettled(() => service.renewExpiringAutoClose(ids));
    }, [service, marketIds]);
};
