import { useCallback } from 'react';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { createPerpsApi } from '@tonkeeper/core/dist/service/perps/perpsApi';
import {
    perpsWaitMetricType,
    recordPerpsWait
} from '@tonkeeper/core/dist/service/perps/perpsClientMetrics';
import { PerpsPendingTradingAction } from '@tonkeeper/core/dist/service/perps/trading/perpsPendingModels';
import { PerpsReconcileResult } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingReconcile';

import { useActiveAccount } from '../wallet';

let hiddenCount = 0;
let watchingVisibility = false;

/** Time spent in the background is not time spent waiting on the service. */
const watchVisibility = () => {
    if (watchingVisibility || typeof document === 'undefined') return;
    watchingVisibility = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') hiddenCount += 1;
    });
};

/**
 * Starts timing a trade at its confirm. The returned function reports the
 * wait to tk-perps once the operation settles: only a market open or a close
 * that was confirmed while the app stayed in front.
 */
export const usePerpsWaitMeasurement = () => {
    const credentials = multichainApiWalletCredentials(useActiveAccount());

    return useCallback(() => {
        watchVisibility();
        const startedAt = performance.now();
        const hiddenAtStart = hiddenCount;
        return (pending: PerpsPendingTradingAction, settle: Promise<PerpsReconcileResult>) => {
            const type = perpsWaitMetricType(pending.payload);
            if (!credentials || !type) return;
            void settle.then(outcome => {
                if (outcome !== 'confirmed' || hiddenCount !== hiddenAtStart) return;
                return recordPerpsWait(
                    createPerpsApi(credentials),
                    type,
                    performance.now() - startedAt
                ).catch(() => undefined);
            });
        };
    }, [credentials]);
};
