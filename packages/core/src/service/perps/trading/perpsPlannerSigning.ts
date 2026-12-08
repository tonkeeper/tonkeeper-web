import type {
    LighterPerps,
    PerpetualApproval,
    PerpetualOperation,
    PerpetualStep,
    PerpsAppliedPrerequisite as SdkPerpsAppliedPrerequisite,
    PerpsScope,
    PerpsSigningValidationContext
} from '@tonkeeper/chainkit';

import { chainkit } from '../../../chains/chainkitLoader';
import type { PerpsMarketContext, PerpsTradeIntent } from './perpsPlannerModels';
import {
    LighterConstants,
    PERPS_LEVERAGE_STEP_ID,
    freshnessPolicy,
    nowUnixMs
} from './perpsPlannerRules';
import {
    toSdkAccountSnapshot,
    toSdkFreshnessPolicy,
    toSdkMarketSnapshot,
    toSdkRules
} from './perpsPlannerSdk';

/** A step the venue accepted, as the planner takes it back when it signs or replans. */
export type PerpsAppliedPrerequisite =
    | {
          readonly kind: 'LeverageApplied';
          readonly operationId: string;
          readonly scope: PerpsScope;
          readonly initialMarginBps: number;
          readonly marginMode: number;
      }
    | {
          readonly kind: 'StepApplied';
          readonly operationId: string;
          readonly scope: PerpsScope;
          readonly stepId: string;
          readonly planDigest: string;
      };

export const toSdkAppliedPrerequisite = (
    applied: PerpsAppliedPrerequisite
): SdkPerpsAppliedPrerequisite => {
    const { Companion } = chainkit().PerpsAppliedPrerequisite;
    return applied.kind === 'LeverageApplied'
        ? Companion.leverageApplied(
              applied.operationId,
              applied.scope,
              applied.initialMarginBps,
              applied.marginMode
          )
        : Companion.stepApplied(
              applied.operationId,
              applied.scope,
              applied.stepId,
              applied.planDigest
          );
};

/** What chain-kit says of signing one step now; `reason` is a `PerpsTradeError` entry. */
export type PerpsVerdict =
    | { readonly kind: 'approved'; readonly approval: PerpetualApproval }
    | { readonly kind: 'alreadySettled' }
    | { readonly kind: 'requiresFreshContext' }
    | { readonly kind: 'requiresPrepare'; readonly reason: string }
    | { readonly kind: 'requiresAppliedStep' };

export const signingContext = (
    context: PerpsMarketContext,
    applied: readonly PerpsAppliedPrerequisite[]
): PerpsSigningValidationContext =>
    new (chainkit().PerpsSigningValidationContext)(
        toSdkRules(context.rules),
        toSdkAccountSnapshot(context.accountSnapshot),
        applied.map(toSdkAppliedPrerequisite),
        toSdkFreshnessPolicy(freshnessPolicy()),
        context.marketSnapshot ? toSdkMarketSnapshot(context.marketSnapshot) : null
    );

export const verdict = (
    lighter: LighterPerps,
    plan: PerpetualOperation,
    stepId: string,
    context: PerpsMarketContext,
    applied: readonly PerpsAppliedPrerequisite[]
): PerpsVerdict => {
    const validation = lighter.validateForSigning(
        plan,
        stepId,
        signingContext(context, applied),
        nowUnixMs()
    );
    switch (validation.kind) {
        case 'Approved':
            return validation.approval
                ? { kind: 'approved', approval: validation.approval }
                : { kind: 'requiresAppliedStep' };
        case 'AlreadySettled':
            return { kind: 'alreadySettled' };
        case 'RequiresFreshContext':
            return { kind: 'requiresFreshContext' };
        case 'RequiresPrepare':
            return { kind: 'requiresPrepare', reason: validation.reason ?? '' };
        default:
            return { kind: 'requiresAppliedStep' };
    }
};

/**
 * What an executed step leaves for the next one to build on. The leverage step
 * records the margin it set, so the order after it validates against that
 * setting rather than the one the read saw.
 */
export const prerequisite = (
    step: PerpetualStep,
    plan: PerpetualOperation,
    intent: PerpsTradeIntent,
    context: PerpsMarketContext
): PerpsAppliedPrerequisite => {
    if (step.stepId === PERPS_LEVERAGE_STEP_ID) {
        const { marginSettings } = context.accountSnapshot;
        let initialMarginBps: number;
        if (intent.kind === 'Open' || intent.kind === 'Add') {
            initialMarginBps = intent.initialMarginBps;
        } else if (marginSettings.kind === 'Known') {
            initialMarginBps = marginSettings.initialMarginBps;
        } else {
            initialMarginBps = context.rules.minInitialMarginBps;
        }
        return {
            kind: 'LeverageApplied',
            operationId: plan.operationId,
            scope: context.scope,
            initialMarginBps,
            marginMode: LighterConstants.IsolatedMargin
        };
    }
    return {
        kind: 'StepApplied',
        operationId: plan.operationId,
        scope: context.scope,
        stepId: step.stepId,
        planDigest: plan.planDigest
    };
};
