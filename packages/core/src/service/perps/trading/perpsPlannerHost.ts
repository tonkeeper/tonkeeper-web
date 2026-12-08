import type {
    Perpetual,
    PerpetualApproval,
    PerpetualOperation,
    PerpetualStep,
    PerpsExecutionDelegate,
    PerpsSigningKey,
    PerpsSigningValidationContext
} from '@tonkeeper/chainkit';
import { v4 as uuidv4 } from 'uuid';

import { chainkit } from '../../../chains/chainkitLoader';
import type { Integrator } from '../../../perpsApiGenerated';
import { delay } from '../../../utils/common';
import type { PerpsApi } from '../perpsApi';
import type { PerpsSecurityConfig } from '../perpsSecurityConfig';
import { loadPerpetual } from '../perpsTradingKey';
import { PerpsPlannerMapping } from './perpsPlannerMapping';
import type {
    PerpetualMarketSnapshot,
    PerpsMarketContext,
    PerpsOpenIntent,
    PerpsTradeIntent
} from './perpsPlannerModels';
import { readMarketContext, readMarketSnapshot } from './perpsPlannerReads';
import type { PerpsMarketContextRequest, PerpsPlannerReads } from './perpsPlannerReads';
import { LighterConstants, PERPS_LEVERAGE_STEP_ID } from './perpsPlannerRules';
import {
    PerpsTradeFailureError,
    perpsValue,
    toSdkAccountSnapshot,
    toSdkFreshnessPolicy,
    toSdkMarketSnapshot,
    toSdkRules
} from './perpsPlannerSdk';
import { toSdkTradeIntent } from './perpsPlannerSdkIntent';
import * as signing from './perpsPlannerSigning';
import type { PerpsAppliedPrerequisite, PerpsVerdict } from './perpsPlannerSigning';
import { INT64_MAX } from './perpsScaled';
import { PerpsServerClock, perpsServerClock } from './perpsServerClock';
import { PerpsTradingError } from './perpsTradingError';
import { perpsStepOutcomeError, toPerpsTradingError } from './perpsTradingErrorMapper';
import type { PerpsMarginChangeLimits, PerpsSizeChangeLimits } from './perpsTradingModels';

/** One market read before any intent exists, so an intent can be built from its position. */
export interface PerpsReviewInputs {
    readonly context: PerpsMarketContext;
    readonly marketSnapshot?: PerpetualMarketSnapshot;
    readonly symbol: string;
}

export interface PerpsPlannedTrade {
    readonly intent: PerpsTradeIntent;
    readonly context: PerpsMarketContext;
    readonly marketSnapshot?: PerpetualMarketSnapshot;
    readonly plan: PerpetualOperation;
}

/** The plan signs a leverage update before its order. */
export const perpsSetsLeverage = (planned: PerpsPlannedTrade): boolean =>
    planned.plan.steps.some(step => step.stepId === PERPS_LEVERAGE_STEP_ID);

export interface PerpsPlannerHostOptions {
    readonly api: PerpsApi;
    /** chain-kit signs only the plans its own instance prepared, so every host shares one. */
    readonly perpetual: Perpetual;
    readonly readIntegrator?: (walletId: string) => Promise<Integrator>;
    readonly sleep?: (ms: number) => Promise<unknown>;
    readonly serverClock?: PerpsServerClock;
    readonly reissueReadOnlyToken?: () => Promise<boolean>;
    /** Every market a plan is built for is checked against it. */
    readonly securityConfig: () => Promise<PerpsSecurityConfig | undefined>;
}

const MAX_FRESH_READS = 10;
const MAX_DEPTH_READS = 4;
const MAX_ITERATIONS = 32;
const FRESH_READ_DELAY_MS = 1000;

const unfinished = (applied: readonly PerpsAppliedPrerequisite[]) =>
    new PerpsTradingError(
        applied.length === 0 ? 'stalePreparedTransaction' : 'operationInProgress'
    );

/**
 * Drives one trade through chain-kit's planner: reads the market, prepares the
 * plan, then signs and sends its steps in order, rereading or replanning when
 * the planner asks for it. Every read goes through the constructor's
 * dependencies, so it can be driven without a network.
 */
export class PerpsPlannerHost {
    private readonly reads: PerpsPlannerReads;

    private readonly perpetual: Perpetual;

    private readonly sleep: (ms: number) => Promise<unknown>;

    constructor(options: PerpsPlannerHostOptions) {
        const { api } = options;
        this.reads = {
            api,
            readIntegrator: options.readIntegrator ?? (() => api.integrator.getIntegrator()),
            serverClock: options.serverClock ?? perpsServerClock,
            reissueReadOnlyToken: options.reissueReadOnlyToken ?? (async () => false),
            securityConfig: options.securityConfig
        };
        this.perpetual = options.perpetual;
        this.sleep = options.sleep ?? delay;
    }

    /** A host on the app's one `Perpetual`, once its signer has booted. */
    static async load(
        options: Omit<PerpsPlannerHostOptions, 'perpetual'>
    ): Promise<PerpsPlannerHost> {
        return new PerpsPlannerHost({ ...options, perpetual: await loadPerpetual() });
    }

    signingKey(privateKeyHex: string, accountIndex: bigint, chainId: number): PerpsSigningKey {
        return perpsValue(this.perpetual.lighter.signingKey(privateKeyHex, accountIndex, chainId));
    }

    context(request: PerpsMarketContextRequest): Promise<PerpsMarketContext> {
        return readMarketContext(this.reads, request);
    }

    /** A book that cut off before the depth the plan needs is read again twice as deep. */
    /**
     * The least margin the venue takes for `open` on the market `context` read. The venue's
     * minimum is an order value, so it is priced on the market's snapshot, read as a plan reads it.
     */
    async minimumOpenMarginUsd(
        open: PerpsOpenIntent,
        context: PerpsMarketContext
    ): Promise<number> {
        const marketSnapshot =
            context.marketSnapshot ??
            (await this.marketSnapshot(
                open,
                context,
                PerpsPlannerMapping.snapshotNeed(open, context).coverageQuote
            ));
        return PerpsPlannerMapping.minimumOpenMarginUsd({
            open,
            rules: context.rules,
            marketSnapshot,
            nowUnixMs: PerpsPlannerMapping.nowUnixMs(),
            bounds: this.perpetual.bounds
        });
    }

    /** What a margin change may move on the position `context` read, in USD. */
    marginChangeLimits(context: PerpsMarketContext): PerpsMarginChangeLimits {
        return PerpsPlannerMapping.marginChangeLimits(context, this.perpetual.bounds);
    }

    /** What a size change may add or reduce on the position `context` read, in USD of margin. */
    sizeChangeLimits(context: PerpsMarketContext): PerpsSizeChangeLimits {
        return PerpsPlannerMapping.sizeChangeLimits(context, this.perpetual.bounds);
    }

    async plan(intent: PerpsTradeIntent, context: PerpsMarketContext): Promise<PerpsPlannedTrade> {
        let coverage = PerpsPlannerMapping.snapshotNeed(intent, context).coverageQuote;
        for (let read = 0; read < MAX_DEPTH_READS; read++) {
            const snapshot = await this.marketSnapshot(intent, context, coverage);
            try {
                const plan = this.prepare(intent, context, snapshot);
                return {
                    intent,
                    context: { ...context, marketSnapshot: snapshot },
                    marketSnapshot: snapshot,
                    plan
                };
            } catch (e) {
                const needsMoreDepth =
                    e instanceof PerpsTradeFailureError &&
                    e.failure.kind === 'NeedsMoreDepth' &&
                    snapshot?.book?.truncatedAtCoverage === true &&
                    coverage <= INT64_MAX / 2n;
                if (!needsMoreDepth) throw e;
                coverage *= 2n;
            }
        }
        throw new PerpsTradingError('insufficientLiquidity');
    }

    prepare(
        intent: PerpsTradeIntent,
        context: PerpsMarketContext,
        marketSnapshot: PerpetualMarketSnapshot | undefined,
        applied: readonly PerpsAppliedPrerequisite[] = []
    ): PerpetualOperation {
        const request = new (chainkit().PerpsPrepareRequest)(
            toSdkTradeIntent(intent),
            toSdkRules(context.rules),
            toSdkAccountSnapshot(context.accountSnapshot),
            marketSnapshot ? toSdkMarketSnapshot(marketSnapshot) : null,
            uuidv4(),
            PerpsPlannerMapping.nowUnixMs(),
            toSdkFreshnessPolicy(PerpsPlannerMapping.freshnessPolicy()),
            applied.map(signing.toSdkAppliedPrerequisite)
        );
        return perpsValue(this.perpetual.lighter.prepare(request));
    }

    async execute(
        planned: PerpsPlannedTrade,
        signingKey: PerpsSigningKey,
        execution: PerpsExecutionDelegate
    ): Promise<void> {
        const { intent } = planned;
        const applied: PerpsAppliedPrerequisite[] = [];
        const completed = new Set<string>();
        const currentPlan = planned.plan;
        let currentContext = planned.context;
        let freshReads = 0;
        let iterations = 0;
        for (;;) {
            const step = currentPlan.steps.find(s => !completed.has(s.stepId));
            if (!step) return;
            iterations += 1;
            if (iterations > MAX_ITERATIONS) throw unfinished(applied);
            const verdict = this.verdict(currentPlan, step.stepId, currentContext, applied);
            switch (verdict.kind) {
                case 'approved':
                    await this.executeStep(currentPlan, step, currentContext, applied, {
                        approval: verdict.approval,
                        signingKey,
                        execution
                    });
                    applied.push(this.prerequisite(step, currentPlan, intent, currentContext));
                    completed.add(step.stepId);
                    break;
                case 'alreadySettled':
                    completed.add(step.stepId);
                    break;
                case 'requiresFreshContext':
                    if (freshReads >= MAX_FRESH_READS) throw unfinished(applied);
                    freshReads += 1;
                    await this.sleep(FRESH_READ_DELAY_MS);
                    currentContext = await this.refresh(currentContext);
                    break;
                case 'requiresPrepare':
                    throw new PerpsTradingError('stalePreparedTransaction', verdict.reason);
                case 'requiresAppliedStep':
                    throw unfinished(applied);
            }
        }
    }

    verdict(
        plan: PerpetualOperation,
        stepId: string,
        context: PerpsMarketContext,
        applied: readonly PerpsAppliedPrerequisite[]
    ): PerpsVerdict {
        return signing.verdict(this.perpetual.lighter, plan, stepId, context, applied);
    }

    signingContext(
        context: PerpsMarketContext,
        applied: readonly PerpsAppliedPrerequisite[]
    ): PerpsSigningValidationContext {
        return signing.signingContext(context, applied);
    }

    marketSnapshot(
        intent: PerpsTradeIntent,
        context: PerpsMarketContext,
        coverageQuote?: bigint
    ): Promise<PerpetualMarketSnapshot | undefined> {
        return readMarketSnapshot(this.reads, intent, context, coverageQuote);
    }

    refresh(context: PerpsMarketContext): Promise<PerpsMarketContext> {
        return this.context({
            walletId: context.walletId,
            marketId: context.rules.marketId,
            scope: context.scope,
            environment: context.scope.environment
        });
    }

    prerequisite(
        step: PerpetualStep,
        plan: PerpetualOperation,
        intent: PerpsTradeIntent,
        context: PerpsMarketContext
    ): PerpsAppliedPrerequisite {
        return signing.prerequisite(step, plan, intent, context);
    }

    /** The deadline is signed on the server's time, which is what the venue checks it against. */
    private async executeStep(
        plan: PerpetualOperation,
        step: PerpetualStep,
        context: PerpsMarketContext,
        applied: readonly PerpsAppliedPrerequisite[],
        signer: {
            approval: PerpetualApproval;
            signingKey: PerpsSigningKey;
            execution: PerpsExecutionDelegate;
        }
    ): Promise<void> {
        await this.reads.serverClock.sync();
        const now = PerpsPlannerMapping.nowUnixMs();
        const signingNow = BigInt(Math.trunc(this.reads.serverClock.signingNowMs(Number(now))));
        const defaultExpiry = signingNow + chainkit().Perpetual.Companion.lighterDefaultTxExpiryMs;
        const expiry =
            defaultExpiry < LighterConstants.MaxTimestamp
                ? defaultExpiry
                : LighterConstants.MaxTimestamp;
        const outcome = await this.perpetual.lighter
            .executeStep(
                plan,
                step.stepId,
                this.signingContext(context, applied),
                signer.approval,
                signer.signingKey,
                signer.execution,
                uuidv4(),
                now,
                expiry
            )
            .catch(async e => {
                throw await toPerpsTradingError(e);
            });
        const failure = perpsStepOutcomeError(outcome);
        if (failure) throw failure;
    }
}
