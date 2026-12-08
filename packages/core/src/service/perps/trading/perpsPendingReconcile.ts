import type { PositionStateOrder } from '../../../perpsApiGenerated';
import type { PerpsPendingAutoCloseChange } from './perpsAutoCloseChange';
import { PerpsAutoCloseChangePlanner } from './perpsAutoCloseChange';
import { canStillLand, hasOnlyAcceptedSignedSteps } from './perpsPendingModels';
import type { PerpsPendingSignedStep, PerpsPendingTradingAction } from './perpsPendingModels';
import type { PerpsTkDecision } from './perpsTkReconcile';
import { isAmbiguousPerpsError } from './perpsTradingError';
import type { PerpsTradingError } from './perpsTradingError';
import { perpsTriggerCancelKey } from './perpsTradingModels';
import type { PerpsTriggerOrderSummary } from './perpsTradingModels';

/**
 * An operation with no order key to ask about: nothing of it reached the
 * venue once every step was accepted without placing an order, or once no
 * signed payload can land any more.
 */
const withoutOrderKey = (pending: PerpsPendingTradingAction, now: number): PerpsTkDecision =>
    hasOnlyAcceptedSignedSteps(pending) || !canStillLand(pending, now) ? 'notSubmitted' : 'pending';

/** An order the service never heard of, past the expiry of its transaction, was not placed. */
const withOrderKey = (args: {
    decision: PerpsTkDecision;
    orders: readonly PositionStateOrder[];
    pending: PerpsPendingTradingAction;
    now: number;
}): PerpsTkDecision =>
    args.decision === 'pending' && args.orders.length === 0 && !canStillLand(args.pending, args.now)
        ? 'notSubmitted'
        : args.decision;

/**
 * A step left in `sending` is the reload window: the request may have reached
 * the venue, so it is reconciled as unknown and never sent again.
 */
const interruptedSend = (
    pending: PerpsPendingTradingAction
): PerpsPendingSignedStep | undefined => {
    const step = pending.signedSteps?.find(s => s.state === 'sending');
    return step && { ...step, state: 'unknown' };
};

const unsentStep = (pending: PerpsPendingTradingAction): PerpsPendingSignedStep | undefined =>
    pending.signedSteps?.find(step => step.state === 'signed');

/** A clear refusal settles an operation only while nothing of it is on the venue. */
const refusedSendSettles = (
    error: PerpsTradingError,
    pending: PerpsPendingTradingAction
): boolean =>
    !isAmbiguousPerpsError(error.kind) &&
    (pending.orderRefs ?? []).length === 0 &&
    (pending.signedSteps ?? []).every(step => step.state !== 'accepted');

/**
 * Whether the resting legs are what the change asked for. Setting: the live
 * legs match the target exactly, so a venue that stacked a second leg instead
 * of replacing the first never confirms. Clearing: the replaced legs are
 * gone; one that fired reads the same as one that was canceled.
 */
const autoCloseConfirmed = (
    change: PerpsPendingAutoCloseChange,
    orders: readonly PerpsTriggerOrderSummary[]
): boolean => {
    const live = new Set(orders.map(perpsTriggerCancelKey));
    const replacedGone = change.restingOrderIndexes.every(index => !live.has(index));
    return change.target
        ? PerpsAutoCloseChangePlanner.matches(change.target, orders) && replacedGone
        : replacedGone;
};

export const PerpsPendingReconcile = {
    withoutOrderKey,
    withOrderKey,
    interruptedSend,
    unsentStep,
    refusedSendSettles,
    autoCloseConfirmed
} as const;
