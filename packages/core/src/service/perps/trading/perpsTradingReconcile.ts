import type { PositionState } from '../../../perpsApiGenerated';
import type { PerpsPendingAutoCloseChange } from './perpsAutoCloseChange';
import { toPerpsApiError } from '../perpsApi';
import { PerpsBackendMapping } from './perpsBackendMapping';
import type { PerpsPendingJournal } from './perpsPendingJournal';
import {
    canStillLand,
    isBackgroundCorrection,
    positionOrderRef,
    triggerOrderRefs
} from './perpsPendingModels';
import type { PerpsPendingTradingAction } from './perpsPendingModels';
import { PerpsPendingReconcile } from './perpsPendingReconcile';
import { PerpsTkReconcile } from './perpsTkReconcile';
import type { PerpsTkDecision } from './perpsTkReconcile';
import { PerpsTradingError } from './perpsTradingError';
import {
    loadAccountSnapshot,
    loadPositionState,
    loadTradingScreen,
    restingTriggerOrders
} from './perpsTradingReads';
import type { PerpsTradingReads } from './perpsTradingReads';
import type {
    PerpsCountedPosition,
    PerpsPendingLimitOrderChange,
    PerpsPendingMarginChange,
    PerpsPendingSizeChange
} from './perpsTradingModels';

/**
 * What became of one submitted operation. `partiallyFilled` is a trade, not a
 * refusal: the order traded for less than was reviewed and nothing more of it
 * will, so the operation is settled and the position shows what happened.
 */
export type PerpsReconcileResult =
    | 'confirmed'
    | 'partiallyFilled'
    | 'pending'
    | { readonly failed: PerpsTradingError };

export interface PerpsReconcileDeps extends PerpsTradingReads {
    readonly journal: PerpsPendingJournal;
    readonly markPrice?: (marketId: number) => Promise<number | undefined>;
    /** Called before the entry leaves the journal, so a reader that finds it gone has the verdict. */
    readonly onSettled?: (
        pending: PerpsPendingTradingAction,
        succeeded: boolean,
        partlyFilled?: boolean
    ) => void;
    readonly onPositionCounted?: (operationId: string, position: PerpsCountedPosition) => void;
}

export const isPerpsReconcileSettled = (result: PerpsReconcileResult): boolean =>
    result !== 'pending';

const resolveSettled = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    succeeded: boolean,
    partlyFilled = false
): Promise<void> => {
    if (!isBackgroundCorrection(pending)) deps.onSettled?.(pending, succeeded, partlyFilled);
    await deps.journal.removePending(pending.operationId, !succeeded).catch(() => undefined);
};

/**
 * The one place a decision turns into a result: a settled operation leaves
 * the journal, a refusal is reported, and a read that failed is not an answer
 * yet.
 */
const settle = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    decide: () => Promise<PerpsTkDecision>
): Promise<PerpsReconcileResult> => {
    let decision: PerpsTkDecision;
    try {
        decision = await decide();
    } catch {
        return 'pending';
    }
    if (decision === 'pending') return 'pending';
    if (decision === 'confirmed' || decision === 'partiallyFilled') {
        await resolveSettled(deps, pending, true, decision === 'partiallyFilled');
        return decision;
    }
    await resolveSettled(deps, pending, false);
    return {
        failed:
            decision === 'notSubmitted'
                ? new PerpsTradingError('stalePreparedTransaction')
                : PerpsBackendMapping.rejectionError(decision.failed)
    };
};

/**
 * Asks about the operation's own order by its client index. The unfiltered
 * position would take a sibling order on the same market as proof that this
 * one filled.
 */
const reconcileByState = (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    decide: (state: PositionState) => PerpsTkDecision | Promise<PerpsTkDecision>
): Promise<PerpsReconcileResult> =>
    settle(deps, pending, async () => {
        const now = deps.serverClock.serverNowMs();
        const ref = positionOrderRef(pending);
        if (!ref) return PerpsPendingReconcile.withoutOrderKey(pending, now);
        let state: PositionState;
        try {
            state = await loadPositionState(deps, pending.marketId, ref.clientOrderIndex);
        } catch (e) {
            // A 404 is read as the empty state the contract promises for a
            // market with no record, and still goes through `decide`: a limit
            // open resting on the book is found only by its open-orders check.
            if (!(await toPerpsApiError(e)).isNotFound) throw e;
            state = { marketIndex: pending.marketId, open: null, lastClosed: null, orders: [] };
        }
        return PerpsPendingReconcile.withOrderKey({
            decision: await decide(state),
            orders: state.orders,
            pending,
            now
        });
    });

const reconcileOpen = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    limitPrice: number | undefined
): Promise<PerpsReconcileResult> => {
    const isLimit = limitPrice !== undefined;
    let counted: PerpsCountedPosition | undefined;
    const result = await reconcileByState(deps, pending, async state => {
        const heard = PerpsTkReconcile.open({
            state,
            isLimit,
            expectedBaseSize: pending.expectedBaseSize
        });
        if (!isLimit && heard === 'confirmed') counted = PerpsTkReconcile.countedOpen(state);
        const ref = positionOrderRef(pending);
        if (!isLimit || heard !== 'pending' || !ref) return heard;
        // A limit open the service has not heard of may rest on the book: only
        // the open orders tell. Unread, they are no answer, and past the expiry
        // a 'pending' here would settle a resting order as not placed.
        const screen = await loadTradingScreen(deps, pending.marketId);
        if (!screen.openOrders) throw new Error('perps open orders are not readable');
        return PerpsTkReconcile.limitOpen({
            heard,
            openOrders: screen.openOrders,
            clientOrderIndex: ref.clientOrderIndex
        });
    });
    if (result === 'confirmed' && counted) {
        const markPrice = await deps.markPrice?.(pending.marketId).catch(() => undefined);
        deps.onPositionCounted?.(pending.operationId, { ...counted, markPrice });
    }
    return result;
};

const reconcileSizeChange = (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingSizeChange
): Promise<PerpsReconcileResult> =>
    settle(deps, pending, async () => {
        const ref = positionOrderRef(pending);
        if (!ref) {
            return PerpsPendingReconcile.withoutOrderKey(pending, deps.serverClock.serverNowMs());
        }
        const state = await loadPositionState(deps, pending.marketId, ref.clientOrderIndex);
        const heard = PerpsTkReconcile.sizeChange({
            state,
            expectedBaseDelta: change.expectedBaseDelta
        });
        let decision: PerpsTkDecision;
        if (heard !== undefined) decision = heard;
        else {
            const { positions } = await loadAccountSnapshot(deps);
            decision = PerpsTkReconcile.sizeChangeFromBaseSize(
                change,
                positions.find(position => position.marketId === pending.marketId)?.baseSize
            );
        }
        return PerpsPendingReconcile.withOrderKey({
            decision,
            orders: state.orders,
            pending,
            now: deps.serverClock.serverNowMs()
        });
    });

/**
 * Each leg is asked about by its own key, as the state endpoint answers for
 * one order at a time. What the venue holds is read whatever the legs said: a
 * cancel creates no order to ask about, and a trigger order that was placed
 * rests unheard-of until it fires.
 */
const decideAutoClose = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingAutoCloseChange
): Promise<PerpsTkDecision> => {
    const legs: PerpsTkDecision[] = [];
    for (const ref of triggerOrderRefs(pending)) {
        const state = await loadPositionState(deps, pending.marketId, ref.clientOrderIndex);
        legs.push(PerpsTkReconcile.autoCloseLeg(state));
    }
    const resting = await restingTriggerOrders(deps, pending.marketId, pending.side);
    return PerpsTkReconcile.autoCloseChange({
        legs,
        restingMatchesTarget: resting && PerpsPendingReconcile.autoCloseConfirmed(change, resting)
    });
};

/** What a renewal may sign again is only what the venue was seen to hold. */
const recordConfirmedAutoClose = (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingAutoCloseChange
): Promise<void> =>
    deps.journal
        .confirmAutoClose(pending.marketId, pending.orderRefs ?? [], change.target)
        .catch(() => undefined);

const reconcileAutoClose = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingAutoCloseChange
): Promise<PerpsReconcileResult> => {
    const result = await settle(deps, pending, () => decideAutoClose(deps, pending, change));
    if (result === 'confirmed') await recordConfirmedAutoClose(deps, pending, change);
    return result;
};

/**
 * The size change settled the operation already; its auto-close part only
 * records the legs the venue holds. Settling it again would report the
 * operation a second time, and a refused leg would then drop the ROI
 * corrections of an order that filled.
 */
const reconcileSizeChangeAutoClose = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingAutoCloseChange
): Promise<void> => {
    const decision = await decideAutoClose(deps, pending, change).catch(() => 'pending' as const);
    if (decision === 'confirmed') await recordConfirmedAutoClose(deps, pending, change);
};

/**
 * A margin move has no order to ask about, and a position that is gone never
 * confirms it: a liquidation racing the change is a different outcome.
 */
const reconcileMargin = (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingMarginChange
): Promise<PerpsReconcileResult> =>
    settle(deps, pending, async () => {
        const { positions } = await loadAccountSnapshot(deps);
        return PerpsTkReconcile.marginChange({
            change,
            currentMarginUsd: positions.find(position => position.marketId === pending.marketId)
                ?.marginUsd,
            canStillLand: canStillLand(pending, deps.serverClock.serverNowMs())
        });
    });

const reconcileLimitOrder = (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction,
    change: PerpsPendingLimitOrderChange
): Promise<PerpsReconcileResult> =>
    settle(deps, pending, async () => {
        const detail = change.orderId
            ? await deps.api.orders.getOrder({ id: change.orderId }).catch(() => undefined)
            : undefined;
        if (detail) return PerpsTkReconcile.limitChangeFromDetail(change, detail);
        const screen = await loadTradingScreen(deps, pending.marketId);
        const ordersReadable = PerpsBackendMapping.ordersReadable(screen);
        const matching = PerpsBackendMapping.matchingOrder(
            screen.openOrders ?? [],
            change.orderIndex
        );
        if (
            change.orderId === undefined &&
            change.kind === 'cancel' &&
            ordersReadable &&
            !matching
        ) {
            // A TP/SL leg of a limit order has no id of its own: it is gone once no order carries it.
            return PerpsBackendMapping.autoCloseLeg(screen.openOrders, change.orderIndex)
                ? 'pending'
                : 'confirmed';
        }
        return PerpsTkReconcile.limitChangeFromOrders({ change, ordersReadable, matching });
    });

/** One entry point for every operation: what to look at is in the payload. */
export const reconcilePerpsPending = async (
    deps: PerpsReconcileDeps,
    pending: PerpsPendingTradingAction
): Promise<PerpsReconcileResult> => {
    if (pending.walletId !== deps.walletId) return 'pending';
    const { payload } = pending;
    switch (payload.kind) {
        case 'open': {
            const result = await reconcileOpen(deps, pending, payload.limitPrice);
            if (payload.autoClose && (result === 'confirmed' || result === 'partiallyFilled')) {
                await deps.journal
                    .confirmAutoClose(pending.marketId, pending.orderRefs ?? [], payload.autoClose)
                    .catch(() => undefined);
            }
            return result;
        }
        case 'close':
            return reconcileByState(deps, pending, state =>
                PerpsTkReconcile.close({
                    state,
                    expectedBaseSize: pending.expectedBaseSize ?? pending.positionBaseSizeBefore
                })
            );
        case 'sizeChange': {
            const position = await reconcileSizeChange(deps, pending, payload.change);
            if (payload.autoClose && (position === 'confirmed' || position === 'partiallyFilled')) {
                await reconcileSizeChangeAutoClose(deps, pending, payload.autoClose);
            }
            return position;
        }
        case 'marginChange':
            return reconcileMargin(deps, pending, payload.change);
        case 'autoCloseChange':
            return reconcileAutoClose(deps, pending, payload.change);
        case 'limitOrderChange':
            return reconcileLimitOrder(deps, pending, payload.change);
        case 'autoCloseRebase':
            return 'pending';
    }
};
