import BigNumber from 'bignumber.js';

import {
    MultichainActivity,
    MultichainActivityAsset,
    PERPS_ACTIVITY_CHAIN
} from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    isPerpsDollar,
    MultichainPerpsActivityKind,
    MultichainPerpsSide,
    perpsMetaOf
} from '@tonkeeper/core/dist/service/multichainPerpsActivity';
import {
    formatPerpsSignedUsd,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    isPerpsWireDecimal,
    PERPS_WIRE_DECIMAL_MAX_EXPONENT
} from '@tonkeeper/core/dist/service/perps/perpsWireDecimal';

import {
    assetChainCode,
    chainBadgeLabel,
    displayTokenSymbol,
    formatHistoryAmount
} from './multichain-history-utils';

const TITLE_KEY: Record<
    MultichainPerpsActivityKind,
    string | Record<MultichainPerpsSide | 'any', string>
> = {
    opened: {
        long: 'multichain_history_perps_opened_long',
        short: 'multichain_history_perps_opened_short',
        any: 'multichain_history_perps_opened'
    },
    increased: {
        long: 'multichain_history_perps_increased_long',
        short: 'multichain_history_perps_increased_short',
        any: 'multichain_history_perps_increased'
    },
    reduced: {
        long: 'multichain_history_perps_reduced_long',
        short: 'multichain_history_perps_reduced_short',
        any: 'multichain_history_perps_reduced'
    },
    closed: {
        long: 'multichain_history_perps_closed_long',
        short: 'multichain_history_perps_closed_short',
        any: 'multichain_history_perps_closed'
    },
    liquidated: {
        long: 'multichain_history_perps_liquidated_long',
        short: 'multichain_history_perps_liquidated_short',
        any: 'multichain_history_perps_liquidated'
    },
    take_profit: 'multichain_history_perps_take_profit_executed',
    stop_loss: 'multichain_history_perps_stop_loss_executed',
    deposit: 'multichain_history_perps_deposit',
    withdrawal: 'multichain_history_perps_withdrawal'
};

/** Position titles name the side when the row carries it. */
export function perpsTitleKey(
    kind: MultichainPerpsActivityKind,
    side: MultichainPerpsSide | undefined
): string {
    const keys = TITLE_KEY[kind];
    return typeof keys === 'string' ? keys : keys[side ?? 'any'];
}

export type PerpsAmountTone = 'positive' | 'negative' | 'neutral';

export interface PerpsRowAmount {
    text: string;
    /** Chain badge after a non-dollar amount. */
    chain?: string;
    tone: PerpsAmountTone;
}

function formatTokenLeg(
    token: MultichainActivityAsset,
    raw: BigNumber,
    positive: boolean
): PerpsRowAmount {
    const tone: PerpsAmountTone = positive ? 'positive' : 'negative';
    const chain = assetChainCode(token);
    const amount = formatHistoryAmount(raw.toFixed(), token.decimals);
    return {
        text: `${positive ? '+' : '−'} ${amount} ${displayTokenSymbol(token)}`,
        chain: chain && chain !== PERPS_ACTIVITY_CHAIN ? chainBadgeLabel(chain) : undefined,
        tone
    };
}

function formatLeg(
    token: MultichainActivityAsset,
    raw: BigNumber,
    positive: boolean
): PerpsRowAmount {
    if (!isPerpsDollar(token)) return formatTokenLeg(token, raw, positive);
    const usd = raw.shiftedBy(-(Number.isFinite(token.decimals) ? token.decimals : 0));
    return {
        text: formatPerpsSignedUsd(positive ? usd : usd.negated()),
        tone: positive ? 'positive' : 'negative'
    };
}

/** An amount or decimals out of the wire bounds would print as a string of any length. */
function wireAmount(raw: string, token: MultichainActivityAsset): BigNumber | undefined {
    const value = new BigNumber(raw);
    if (!value.isFinite() || !isPerpsWireDecimal(value.toString())) return undefined;
    const { decimals } = token;
    if (
        Number.isFinite(decimals) &&
        (!Number.isInteger(decimals) || decimals < 0 || decimals > PERPS_WIRE_DECIMAL_MAX_EXPONENT)
    ) {
        return undefined;
    }
    return value;
}

/**
 * A wallet-side amount, signed from the perps account's side: a deposit
 * credits it, a withdrawal debits it, and a position's result comes in as a
 * profit or goes out as a loss. A withdrawal shows what left the balance,
 * which already holds the fee.
 */
function legAmount(
    activity: MultichainActivity,
    kind: MultichainPerpsActivityKind
): PerpsRowAmount | undefined {
    const inLeg =
        activity.inToken && activity.inAmount
            ? { token: activity.inToken, raw: activity.inAmount, incoming: true }
            : undefined;
    const outLeg =
        activity.outToken && activity.outAmount
            ? { token: activity.outToken, raw: activity.outAmount, incoming: false }
            : undefined;
    const leg = kind === 'withdrawal' ? outLeg ?? inLeg : inLeg ?? outLeg;
    if (!leg) return undefined;

    const value = wireAmount(leg.raw, leg.token);
    if (!value) return undefined;
    const positive =
        kind === 'deposit'
            ? true
            : kind === 'withdrawal'
            ? false
            : leg.incoming !== value.isNegative();
    return formatLeg(leg.token, value.abs(), positive);
}

/** An open or an add shows the margin it put up; every other row its money leg. */
export function perpsRowAmount(
    activity: MultichainActivity,
    kind: MultichainPerpsActivityKind
): PerpsRowAmount | undefined {
    if (kind === 'opened' || kind === 'increased') {
        const margin = new BigNumber(perpsMetaOf(activity).marginUsd ?? NaN);
        if (margin.isFinite() && margin.gt(0)) {
            return { text: formatPerpsUsd(margin), tone: 'neutral' };
        }
    }
    return legAmount(activity, kind);
}

/** What a settled withdrawal brought to the wallet. */
export function perpsWithdrawalReceived(
    activity: MultichainActivity,
    kind: MultichainPerpsActivityKind
): PerpsRowAmount | undefined {
    if (
        kind !== 'withdrawal' ||
        activity.status !== 'confirmed' ||
        !activity.outAmount ||
        !activity.inToken ||
        !activity.inAmount
    ) {
        return undefined;
    }
    const value = wireAmount(activity.inAmount, activity.inToken);
    if (!value || !value.gt(0)) return undefined;
    // The payout is a token on its chain, USDC included: it is not the perps balance's dollar.
    return { ...formatTokenLeg(activity.inToken, value, true), tone: 'neutral' };
}

/**
 * A deposit reads grey until it lands on the perps balance, a withdrawal
 * only when it failed.
 */
export function perpsAmountColor(
    activity: MultichainActivity,
    kind: MultichainPerpsActivityKind,
    tone: PerpsAmountTone
): string {
    const isFailed = activity.status === 'failed' || activity.status === 'dropped';
    const muted =
        (kind === 'deposit' && activity.status !== 'confirmed') ||
        (kind === 'withdrawal' && isFailed);
    if (muted) return 'text-textSecondary';
    if (isFailed) return 'text-accentOrange';
    return tone === 'positive' ? 'text-accentGreen' : 'text-textPrimary';
}
