import { v4 as uuidv4 } from 'uuid';

import type { PerpsApi } from './perpsApi';
import type { PerpsPendingPayload } from './trading/perpsPendingModels';

export type PerpsWaitMetricType = 'position_open' | 'position_close';

/**
 * The waits tk-perps measures: a market open and a close. A limit open rests
 * on the book, so how long it took says nothing about the service.
 */
export const perpsWaitMetricType = (
    payload: PerpsPendingPayload
): PerpsWaitMetricType | undefined => {
    if (payload.kind === 'open') {
        return payload.limitPrice === undefined ? 'position_open' : undefined;
    }
    return payload.kind === 'close' ? 'position_close' : undefined;
};

/** How long the user waited, from the confirm to the result on screen. */
export const recordPerpsWait = (
    api: PerpsApi,
    type: PerpsWaitMetricType,
    durationMs: number
): Promise<void> =>
    api.clientMetrics.recordClientMetrics({
        recordClientMetricsRequest: {
            metrics: [{ id: uuidv4(), type, durationMs: Math.round(durationMs) }]
        }
    });
