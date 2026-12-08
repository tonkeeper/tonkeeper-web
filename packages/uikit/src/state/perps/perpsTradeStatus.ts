import { useSyncExternalStore } from 'react';

import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { PerpsReconcileResult } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingReconcile';

export interface PerpsTradeStatus {
    readonly operationId: string;
    readonly text: string;
    readonly phase: 'pending' | 'done' | 'failed' | 'unknown';
}

const OUTCOME_SHOWN_MS = 4000;

let current: PerpsTradeStatus | undefined;
const listeners = new Set<() => void>();

const show = (next: PerpsTradeStatus | undefined) => {
    current = next;
    listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** How the journal settled an operation; `partlyFilled` traded for less than was reviewed. */
type PerpsSettledVerdict = 'filled' | 'partlyFilled' | 'refused';
type SettledListener = (operationId: string, verdict: PerpsSettledVerdict) => void;

const settledListeners = new Set<SettledListener>();
/** Operations on the toast as being checked, waiting for the journal's verdict. */
const checking = new Map<string, SettledListener>();

/** Told by the trading service of every operation that leaves the journal. */
export const notePerpsOperationSettled = (
    operationId: string,
    succeeded: boolean,
    partlyFilled = false
): void => {
    let verdict: PerpsSettledVerdict = 'refused';
    if (succeeded) verdict = partlyFilled ? 'partlyFilled' : 'filled';
    settledListeners.forEach(listener => listener(operationId, verdict));
};

/**
 * The toast an operation ends on. A position order that traded for less than
 * was reviewed ends on none: "Closed" would be untrue of a position still
 * open, and the refreshed position shows what is left.
 */
const outcomeOf = (
    operationId: string,
    verdict: PerpsSettledVerdict,
    args: { doneText: string; notPlacedText: string; silentOnPartialFill?: boolean }
): PerpsTradeStatus | undefined => {
    if (verdict === 'refused') {
        return { operationId, text: args.notPlacedText, phase: 'failed' };
    }
    if (verdict === 'partlyFilled' && args.silentOnPartialFill) return undefined;
    return { operationId, text: args.doneText, phase: 'done' };
};

/**
 * Keeps an operation the venue has not answered for on the toast as being
 * checked, until the journal settles it, then says how it ended. It does not
 * take the toast from another operation.
 */
const awaitSettlement = (args: {
    operationId: string;
    checkingText: string;
    doneText: string;
    notPlacedText: string;
    silentOnPartialFill?: boolean;
    end: (outcome: PerpsTradeStatus | undefined) => void;
}): void => {
    const { operationId } = args;
    show({ operationId, text: args.checkingText, phase: 'pending' });
    const listener: SettledListener = (settledId, verdict) => {
        if (settledId !== operationId) return;
        settledListeners.delete(listener);
        checking.delete(operationId);
        args.end(outcomeOf(operationId, verdict, args));
    };
    settledListeners.add(listener);
    checking.set(operationId, listener);
};

/**
 * Drops a check whose operation left the journal without this tab hearing the
 * verdict, such as one another tab settled: the spinner must not stay forever.
 */
export const dropPerpsChecksNotIn = (journalIds: ReadonlySet<string>): void => {
    checking.forEach((listener, operationId) => {
        if (journalIds.has(operationId)) return;
        settledListeners.delete(listener);
        checking.delete(operationId);
        if (current?.operationId === operationId) show(undefined);
    });
};

const endFor = (operationId: string) => (outcome: PerpsTradeStatus | undefined) => {
    if (current?.operationId !== operationId) return;
    show(outcome);
    if (!outcome) return;
    window.setTimeout(() => {
        if (current === outcome) show(undefined);
    }, OUTCOME_SHOWN_MS);
};

/**
 * An operation left unanswered by an earlier run, such as one whose send a
 * reload cut short: shown as being checked while nothing else is on the
 * toast, until the journal settles it.
 */
export const watchPerpsUnresolvedOperation = (args: {
    operationId: string;
    checkingText: string;
    doneText: string;
    notPlacedText: string;
    silentOnPartialFill?: boolean;
}): void => {
    if (current !== undefined || checking.has(args.operationId)) return;
    awaitSettlement({ ...args, end: endFor(args.operationId) });
};

/**
 * Puts a sent operation on the status toast until the venue settles it, then
 * its outcome for a few seconds. It outlives the screen that sent it, so the
 * sheet can close as soon as the venue took the order. The latest operation
 * owns the toast; an older one that settles after it says nothing.
 */
export const trackPerpsTrade = (args: {
    operationId: string;
    pendingText: string;
    doneText: string;
    /** While the venue has not answered: the send was cut short, or the reads ran out. */
    checkingText: string;
    notPlacedText: string;
    /** The send's answer never arrived, so the order is checked from the start. */
    unanswered?: boolean;
    /** Ends on no toast when the order trades for less than was reviewed. */
    silentOnPartialFill?: boolean;
    /** Unset for a failure that says nothing, such as a closed password prompt. */
    failedText: (error: PerpsTradingError) => string | undefined;
    settle: Promise<PerpsReconcileResult>;
}): void => {
    const { operationId } = args;
    show({
        operationId,
        text: args.unanswered ? args.checkingText : args.pendingText,
        phase: 'pending'
    });
    const end = endFor(operationId);
    // Heard from the start: the recovery loop can settle the operation while
    // the settle loop is still between reads.
    let heard: PerpsSettledVerdict | undefined;
    const early: SettledListener = (settledId, verdict) => {
        if (settledId === operationId) heard = verdict;
    };
    settledListeners.add(early);
    const checkUntilSettled = () => {
        settledListeners.delete(early);
        if (current?.operationId !== operationId) return;
        if (heard !== undefined) {
            end(outcomeOf(operationId, heard, args));
            return;
        }
        awaitSettlement({ ...args, end });
    };

    args.settle.then(result => {
        if (result === 'pending') {
            checkUntilSettled();
            return;
        }
        settledListeners.delete(early);
        if (typeof result === 'object') {
            const text = args.failedText(result.failed);
            end(text === undefined ? undefined : { operationId, text, phase: 'failed' });
        } else {
            end(
                outcomeOf(
                    operationId,
                    result === 'partiallyFilled' ? 'partlyFilled' : 'filled',
                    args
                )
            );
        }
    }, checkUntilSettled);
};

export const usePerpsTradeStatus = (): PerpsTradeStatus | undefined =>
    useSyncExternalStore(subscribe, () => current);
