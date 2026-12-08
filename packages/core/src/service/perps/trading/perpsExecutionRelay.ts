import type { PerpsExecutionDelegate, PerpsScope, PerpsSignedStep } from '@tonkeeper/chainkit';

import { chainkit } from '../../../chains/chainkitLoader';
import { PerpsApiError } from '../perpsApi';
import { PerpsSubmitLane } from './perpsSubmitLane';
import {
    isAmbiguousPerpsError,
    PerpsTradingError,
    perpsExecutionErrorKind
} from './perpsTradingError';

/** Where a signed step stands, as the pending journal keeps it. */
export type PerpsStepState = 'signed' | 'sending' | 'accepted' | 'unknown';

export type PerpsStepJournal = (step: PerpsSignedStep, state: PerpsStepState) => Promise<void>;

const asTradingError = (e: unknown): PerpsTradingError =>
    e instanceof PerpsTradingError ? e : new PerpsTradingError('unknown', String(e), e);

/** A refusal the service answered itself: the venue never took the transaction or its nonce. */
const leavesNonceUnconsumed = (error: PerpsTradingError): boolean => {
    const api = error.cause instanceof PerpsApiError ? error.cause : undefined;
    if (!api) return false;
    return (
        (api.code !== undefined &&
            api.httpStatus !== null &&
            api.httpStatus >= 400 &&
            api.httpStatus < 500) ||
        api.code === 'region_check_unavailable' ||
        api.isUnauthorized
    );
};

/**
 * The host side of executing a plan step, handed to chain-kit's
 * `executeStep`: the clock, the nonce cursor, the pending journal and the
 * relay to the venue. A refused nonce is answered with a re-sign once per
 * step, reusing the same nonce; a second refusal of the same step leaves
 * it unknown rather than sign a third time.
 */
export class PerpsExecutionRelay {
    /** The venue asked for a new integrator approval; the caller renews it and retries. */
    integratorNotApproved = false;

    /** The venue refused a step outright: it never took it, so nothing it signs can land. */
    sendRefused = false;

    private readonly refusedSteps = new Set<string>();

    private readonly approvalRetriedSteps = new Set<string>();

    private nonceToReuse: bigint | undefined;

    constructor(
        private readonly lane: PerpsSubmitLane,
        private readonly journal: PerpsStepJournal,
        private readonly nowUnixMs: () => bigint,
        /**
         * Renews the integrator approval; the refused step is then signed and sent again.
         * Resolves true when it sent an approval transaction: that transaction takes the
         * nonce the refused step left unused, so the step must not reuse it.
         */
        private readonly refreshIntegrator?: () => Promise<boolean>,
        /**
         * Whether what `step` places may be on the venue. Signed again after an
         * approval, a step carries a new nonce, so both would land if the
         * service had forwarded the first one before it refused.
         */
        private readonly stepMayBeOnVenue?: (step: PerpsSignedStep) => Promise<boolean>
    ) {}

    private async mayResignAfterApproval(step: PerpsSignedStep): Promise<boolean> {
        if (!this.stepMayBeOnVenue) return false;
        try {
            return !(await this.stepMayBeOnVenue(step));
        } catch {
            return false;
        }
    }

    async currentTimeUnixMs(): Promise<bigint> {
        return this.nowUnixMs();
    }

    async nextNonce(_scope: PerpsScope): Promise<bigint> {
        return this.lane.nextNonce();
    }

    async resyncNonce(_scope: PerpsScope): Promise<void> {
        const reuse = this.nonceToReuse;
        if (reuse !== undefined) {
            this.nonceToReuse = undefined;
            this.lane.reuseNonce(reuse);
            return;
        }
        await this.lane.resyncNonce();
    }

    persistSigned(step: PerpsSignedStep): Promise<void> {
        return this.journal(step, 'signed');
    }

    markStepSending(step: PerpsSignedStep): Promise<void> {
        return this.journal(step, 'sending');
    }

    markStepAccepted(step: PerpsSignedStep): Promise<void> {
        return this.journal(step, 'accepted');
    }

    markStepUnknown(step: PerpsSignedStep): Promise<void> {
        return this.journal(step, 'unknown');
    }

    async submit(step: PerpsSignedStep) {
        const { PerpsSubmission } = chainkit();
        const answer = PerpsSubmission.Companion;
        try {
            await this.lane.send(step.txType, step.txInfo, step.txHash, step.nonce);
            return answer.accepted();
        } catch (e) {
            const error = asTradingError(e);
            const apiReason = error.cause instanceof PerpsApiError ? error.cause.reason : undefined;

            if (apiReason === 'resign_required') {
                if (!this.refusedSteps.has(step.stepId)) {
                    this.refusedSteps.add(step.stepId);
                    this.nonceToReuse = step.nonce;
                    return answer.resignRequired();
                }
                this.lane.forgetNonce();
                await this.journal(step, 'unknown').catch(() => undefined);
                return answer.failed(perpsExecutionErrorKind('submitUnknown'), error.message);
            }

            if (
                apiReason === 'integrator_not_approved' &&
                this.refreshIntegrator &&
                !this.approvalRetriedSteps.has(step.stepId)
            ) {
                this.approvalRetriedSteps.add(step.stepId);
                try {
                    const sentApproval = await this.refreshIntegrator();
                    if (!sentApproval) {
                        this.nonceToReuse = step.nonce;
                        return answer.resignRequired();
                    }
                    if (await this.mayResignAfterApproval(step)) return answer.resignRequired();
                    this.lane.forgetNonce();
                    await this.journal(step, 'unknown').catch(() => undefined);
                    return answer.failed(
                        perpsExecutionErrorKind('submitUnknown'),
                        'order may be on the venue'
                    );
                } catch (refreshError) {
                    this.integratorNotApproved = true;
                    this.sendRefused = true;
                    this.lane.returnUnconsumedNonce(step.nonce);
                    const refreshKind = asTradingError(refreshError);
                    return answer.failed(
                        perpsExecutionErrorKind(refreshKind.kind),
                        refreshKind.message
                    );
                }
            }
            if (apiReason === 'integrator_not_approved') {
                this.integratorNotApproved = true;
            }
            const isRetry = this.refusedSteps.has(step.stepId);
            const unconsumed = leavesNonceUnconsumed(error);
            if (unconsumed && !isRetry) {
                this.sendRefused = true;
                this.lane.returnUnconsumedNonce(step.nonce);
            } else if (isAmbiguousPerpsError(error.kind)) {
                await this.journal(step, 'unknown').catch(() => undefined);
            }
            if (unconsumed && isRetry) this.lane.forgetNonce();
            return answer.failed(perpsExecutionErrorKind(error.kind), error.message);
        }
    }

    /** The relay in the shape chain-kit's `executeStep` takes. */
    asDelegate(): PerpsExecutionDelegate {
        return this as unknown as PerpsExecutionDelegate;
    }
}
