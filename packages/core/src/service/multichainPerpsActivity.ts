import type { MultichainActivity, MultichainActivityAsset } from './multichainActivityService';

export type MultichainPerpsSide = 'long' | 'short';
export type MultichainPerpsCloseReason = 'manual' | 'take_profit' | 'stop_loss' | 'liquidation';
/** What happened to the money of a failed withdrawal: `refunded` is back on the perps balance. */
export type MultichainPerpsWithdrawalOutcome = 'refunded' | 'failed' | 'expired';

/**
 * `meta.perps` of a perps row. Figures are decimal strings, absent when the
 * backend does not know them.
 */
export interface MultichainPerpsMeta {
    symbol?: string;
    assetId?: string;
    side?: MultichainPerpsSide;
    reason?: MultichainPerpsCloseReason;
    size?: string;
    sizeUsd?: string;
    entryPrice?: string;
    leverage?: string;
    marginUsd?: string;
    closePrice?: string;
    resultPct?: string;
    fundingUsd?: string;
    withdrawalOutcome?: MultichainPerpsWithdrawalOutcome;
}

/**
 * How a perps row presents. A reduce or a close with a TP, SL or
 * liquidation reason reads as that trigger; a manual one, or one without a
 * reason, as the plain reduce or close.
 */
export type MultichainPerpsActivityKind =
    | 'opened'
    | 'increased'
    | 'reduced'
    | 'closed'
    | 'liquidated'
    | 'take_profit'
    | 'stop_loss'
    | 'deposit'
    | 'withdrawal';

const text = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

const oneOf = <T extends string>(value: unknown, options: readonly T[]): T | undefined =>
    options.includes(value as T) ? (value as T) : undefined;

export function perpsMetaOf(activity: MultichainActivity): MultichainPerpsMeta {
    const raw = activity.meta?.perps;
    if (!raw || typeof raw !== 'object') return {};
    const perps = raw as Record<string, unknown>;
    return {
        symbol: text(perps.symbol),
        assetId: text(perps.asset_id),
        side: oneOf(perps.side, ['long', 'short'] as const),
        reason: oneOf(perps.reason, ['manual', 'take_profit', 'stop_loss', 'liquidation'] as const),
        size: text(perps.size),
        sizeUsd: text(perps.size_usd),
        entryPrice: text(perps.entry_price),
        leverage: text(perps.leverage),
        marginUsd: text(perps.margin_usd),
        closePrice: text(perps.close_price),
        resultPct: text(perps.result_pct),
        fundingUsd: text(perps.funding_usd),
        withdrawalOutcome: oneOf(perps.outcome, ['refunded', 'failed', 'expired'] as const)
    };
}

export function perpsActivityKind(
    activity: MultichainActivity
): MultichainPerpsActivityKind | undefined {
    switch (activity.activityType) {
        case 'perps.position_opened':
            return 'opened';
        case 'perps.position_increased':
            return 'increased';
        case 'perps.position_reduced':
        case 'perps.position_closed':
            switch (perpsMetaOf(activity).reason) {
                case 'liquidation':
                    return 'liquidated';
                case 'take_profit':
                    return 'take_profit';
                case 'stop_loss':
                    return 'stop_loss';
                default:
                    return activity.activityType === 'perps.position_closed' ? 'closed' : 'reduced';
            }
        case 'perps.balance_deposit':
            return 'deposit';
        case 'perps.balance_withdrawal':
            return 'withdrawal';
        default:
            return undefined;
    }
}

/** Perps settle in USDC, which every perps surface shows as dollars. */
export function isPerpsDollar(token: MultichainActivityAsset): boolean {
    return token.symbol === 'USDC';
}
