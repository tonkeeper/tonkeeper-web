import { perpsRequoteDecision } from './perpsDepositRequote';

/** How many times one tap asks for a new quote before it reports the error. */
export const PERPS_MAX_REQUOTES_PER_TAP = 2;

export type PerpsOneTapResult<C, R> =
    | { kind: 'paid'; outcome: R }
    | { kind: 'askPriceChanged'; next: C }
    | { kind: 'waitForTap'; next: C }
    | { kind: 'quoteFailed'; error: unknown }
    | { kind: 'failed'; error: unknown };

export interface PerpsOneTapDeps<C, R> {
    target: C;
    /** What the user was shown; a new quote that credits less than this asks first. */
    shownCreditUnits: bigint;
    feeAccepted: boolean;
    maxRequotes?: number;
    pay: (target: C) => Promise<R>;
    /** `requoted`, `quoteExpired` and `staleAuthorization` start a new quote; any other kind is an error. */
    errorKind: (error: unknown) => string | undefined;
    /** The quote a `requoted` error carries. */
    requotedFrom: (error: unknown, target: C) => C | undefined;
    fetchFresh: () => Promise<C>;
    creditedUnits: (candidate: C) => bigint;
    needsTopUp: (candidate: C) => boolean;
    /** Whether the candidate's route, provider or fees are worse than what the user was shown. */
    costsMore: (candidate: C) => boolean;
    feeUnknown: (candidate: C) => boolean;
    /** Whether the candidate's credit reads on screen as the one the user was shown. */
    readsSame?: (candidate: C) => boolean;
}

/**
 * Pays `target`. A quote that lapsed or was refused is replaced by a new one,
 * and that one is paid at once when it reads no less and costs no more
 * than what the user was shown; otherwise it is returned and waits for a tap.
 */
export const runPerpsOneTapPayment = async <C, R>(
    deps: PerpsOneTapDeps<C, R>
): Promise<PerpsOneTapResult<C, R>> => {
    const maxRequotes = deps.maxRequotes ?? PERPS_MAX_REQUOTES_PER_TAP;
    let target = deps.target;
    for (let requotes = 0; ; requotes++) {
        let next: C;
        try {
            return { kind: 'paid', outcome: await deps.pay(target) };
        } catch (error) {
            if (requotes >= maxRequotes) return { kind: 'failed', error };
            const kind = deps.errorKind(error);
            if (kind === 'requoted') {
                const requoted = deps.requotedFrom(error, target);
                if (!requoted) return { kind: 'failed', error };
                next = requoted;
            } else if (kind === 'quoteExpired' || kind === 'staleAuthorization') {
                try {
                    next = await deps.fetchFresh();
                } catch (refused) {
                    return { kind: 'quoteFailed', error: refused };
                }
            } else {
                return { kind: 'failed', error };
            }
        }
        const decision = perpsRequoteDecision({
            shownCreditUnits: deps.shownCreditUnits,
            nextCreditUnits: deps.creditedUnits(next),
            feeMethodChanged: false,
            needsTopUp: deps.needsTopUp(next),
            costsMore: deps.costsMore(next),
            readsSame: deps.readsSame?.(next)
        });
        if (decision === 'askPriceChanged') return { kind: 'askPriceChanged', next };
        if (decision === 'pay' && (deps.feeAccepted || !deps.feeUnknown(next))) {
            target = next;
            continue;
        }
        return { kind: 'waitForTap', next };
    }
};
