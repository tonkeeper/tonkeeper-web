import { delay } from '../../../utils/common';
import type { PerpsPendingTradingAction } from './perpsPendingModels';
import type { PerpsReconcileResult } from './perpsTradingReconcile';
import type { PerpsTradingService } from './perpsTradingService';

const FAST_READS = 8;
const FAST_READ_MS = 250;
const SLOW_READ_MS = 1000;
const MAX_READS = 67;

/**
 * Reads a sent operation back from the venue until it settles: a 200 from the
 * send means the relay took it, not that it filled. Quick reads first, then
 * one a second. `pending` when it has not settled by the last read; the
 * journal keeps it for recovery.
 */
export const settlePerpsOperation = async (
    service: PerpsTradingService,
    pending: PerpsPendingTradingAction,
    sleep: (ms: number) => Promise<unknown> = delay
): Promise<PerpsReconcileResult> => {
    let result: PerpsReconcileResult = 'pending';
    for (let read = 1; read <= MAX_READS; read++) {
        result = await service.reconcile(pending).catch((): PerpsReconcileResult => 'pending');
        if (result !== 'pending') return result;
        await sleep(read < FAST_READS ? FAST_READ_MS : SLOW_READ_MS);
    }
    return result;
};
