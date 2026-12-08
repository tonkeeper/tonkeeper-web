import type { PerpsSignedStep } from '@tonkeeper/chainkit';

import { LighterConstants, nowUnixMs } from './perpsPlannerRules';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsPendingOrderRef, PerpsPendingOrderRole } from './perpsTradingModels';

/** The client order indices one plan hands out: the order itself, then its auto-close legs. */
export interface PerpsClientOrderIndices {
    readonly order: bigint;
    readonly takeProfit: bigint;
    readonly stopLoss: bigint;
}

export const PERPS_CLIENT_ORDER_INDICES_COUNT = 3n;

const indicesFrom = (first: bigint): PerpsClientOrderIndices => ({
    order: first,
    takeProfit: first + 1n,
    stopLoss: first + 2n
});

/**
 * Hands out the indices of plans that will be signed. Each reservation must
 * land above every index reserved before it, across restarts too, so it is
 * kept in durable storage before it is returned; `nextClientOrderIndices`
 * is the arithmetic, the allocator owns that storage.
 */
export interface PerpsClientOrderIndexAllocator {
    reserve(nowUnixMs: bigint): Promise<PerpsClientOrderIndices>;
}

/**
 * The next reservation after `previousLast`, the last index handed out. A stored
 * value that cannot be read, or holds a number outside the protocol's range, is
 * no worse than none: the clock alone already answers above every index handed
 * out before now, and the planner refuses an index a live order answers for.
 */
export const nextClientOrderIndices = (
    previousLast: bigint | undefined,
    now: bigint
): { indices: PerpsClientOrderIndices; last: bigint } => {
    const minimum = LighterConstants.MinClientOrderIndex;
    const maximum = LighterConstants.MaxClientOrderIndex;
    const previous =
        previousLast !== undefined && previousLast >= minimum && previousLast < maximum
            ? previousLast
            : minimum - 1n;
    const clock = now % maximum;
    const candidate = clock > minimum ? clock : minimum;
    const first = candidate > previous + 1n ? candidate : previous + 1n;
    const last = first + PERPS_CLIENT_ORDER_INDICES_COUNT - 1n;
    if (last >= maximum) {
        throw new PerpsTradingError('protocolFailure', 'client order index exhausted');
    }
    return { indices: indicesFrom(first), last };
};

export const reserveClientOrderIndices = (
    allocator: PerpsClientOrderIndexAllocator
): Promise<PerpsClientOrderIndices> => allocator.reserve(nowUnixMs());

let lastEphemeralClientOrderIndex: bigint | undefined;

/** Nothing reviewed is signed, so these never reach storage. */
export const reviewClientOrderIndices = (): PerpsClientOrderIndices => {
    const { indices, last } = nextClientOrderIndices(lastEphemeralClientOrderIndex, nowUnixMs());
    lastEphemeralClientOrderIndex = last;
    return indices;
};

export const pendingRole = (role: string): PerpsPendingOrderRole | undefined => {
    switch (role) {
        case 'Parent':
            return 'parent';
        case 'TakeProfit':
            return 'takeProfit';
        case 'StopLoss':
            return 'stopLoss';
        case 'Close':
            return 'close';
        case 'Add':
            return 'add';
        default:
            return undefined;
    }
};

export const orderRefs = (step: PerpsSignedStep): PerpsPendingOrderRef[] =>
    step.orders.flatMap(order => {
        const role = pendingRole(order.role);
        return order.clientOrderIndex > 0n && role
            ? [{ role, clientOrderIndex: order.clientOrderIndex }]
            : [];
    });
