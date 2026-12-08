import BigNumber from 'bignumber.js';

import {
    MultichainActivity,
    MultichainActivityAsset
} from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    isPerpsDollar,
    MultichainPerpsActivityKind,
    MultichainPerpsSide,
    perpsMetaOf
} from '@tonkeeper/core/dist/service/multichainPerpsActivity';
import {
    formatPerpsPrice,
    formatPerpsSignedPercent,
    formatPerpsSignedUsd,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { displayTokenSymbol, formatHistoryAmount } from './multichain-history-utils';

export type PerpsPositionEventKind = Exclude<MultichainPerpsActivityKind, 'deposit' | 'withdrawal'>;

export const isPerpsFundingKind = (
    kind: MultichainPerpsActivityKind
): kind is 'deposit' | 'withdrawal' => kind === 'deposit' || kind === 'withdrawal';

/** Every event that takes size off a position: a reduce, a close and the triggers. */
export const isPerpsClosingKind = (kind: PerpsPositionEventKind): boolean =>
    kind !== 'opened' && kind !== 'increased';

const DATE_KEY: Record<
    PerpsPositionEventKind,
    string | Record<MultichainPerpsSide | 'any', string>
> = {
    opened: {
        long: 'multichain_history_perps_details_opened_long',
        short: 'multichain_history_perps_details_opened_short',
        any: 'multichain_history_perps_details_opened'
    },
    increased: {
        long: 'multichain_history_perps_details_increased_long',
        short: 'multichain_history_perps_details_increased_short',
        any: 'multichain_history_perps_details_increased'
    },
    reduced: {
        long: 'multichain_history_perps_details_reduced_long',
        short: 'multichain_history_perps_details_reduced_short',
        any: 'multichain_history_perps_details_reduced'
    },
    closed: {
        long: 'multichain_history_perps_details_closed_long',
        short: 'multichain_history_perps_details_closed_short',
        any: 'multichain_history_perps_details_closed'
    },
    liquidated: {
        long: 'multichain_history_perps_details_liquidated_long',
        short: 'multichain_history_perps_details_liquidated_short',
        any: 'multichain_history_perps_details_liquidated'
    },
    take_profit: 'multichain_history_perps_details_take_profit',
    stop_loss: 'multichain_history_perps_details_stop_loss'
};

/** The `… on <date>` line under the amount; it names the side when the row carries it. */
export function perpsDetailsDateKey(
    kind: PerpsPositionEventKind,
    side: MultichainPerpsSide | undefined
): string {
    const keys = DATE_KEY[kind];
    return typeof keys === 'string' ? keys : keys[side ?? 'any'];
}

const legUsd = (
    token: MultichainActivityAsset | undefined,
    raw: string | undefined,
    usd: number | undefined
): number | undefined => {
    if (usd !== undefined) return usd;
    if (!token || !raw || !isPerpsDollar(token)) return undefined;
    const value = new BigNumber(raw).shiftedBy(
        -(Number.isFinite(token.decimals) ? token.decimals : 0)
    );
    return value.isFinite() ? value.toNumber() : undefined;
};

/** A closing event books its result as a transfer: a profit comes in, a loss goes out. */
export function perpsEventResultUsd(activity: MultichainActivity): number | undefined {
    const income = legUsd(activity.inToken, activity.inAmount, activity.inAmountUsd);
    const outcome = legUsd(activity.outToken, activity.outAmount, activity.outAmountUsd);
    if (income === undefined && outcome === undefined) return undefined;
    return (income ?? 0) - (outcome ?? 0);
}

/** A close shows its result, an open or an add the margin it put up. */
export function perpsEventAmount(
    activity: MultichainActivity,
    kind: PerpsPositionEventKind
): string | undefined {
    if (isPerpsClosingKind(kind)) {
        const result = perpsEventResultUsd(activity);
        return result === undefined ? undefined : formatPerpsSignedUsd(result);
    }
    const margin = new BigNumber(perpsMetaOf(activity).marginUsd ?? NaN);
    return margin.isFinite() ? formatPerpsUsd(margin) : undefined;
}

export interface PerpsDetailRow {
    labelKey: string;
    value: string;
    sub?: string;
}

/** A market whose size precision is not known yet shows this many base decimals. */
const FALLBACK_SIZE_DECIMALS = 6;

const finite = (value: string | undefined): BigNumber | undefined => {
    const bn = new BigNumber(value ?? NaN);
    return bn.isFinite() ? bn : undefined;
};

/** The fee in dollars, and the token it was paid in when that is not the dollar. */
function feeRow(activity: MultichainActivity): PerpsDetailRow | undefined {
    const { feeToken, feeAmount } = activity;
    const usd = legUsd(feeToken, feeAmount, activity.feeAmountUsd);
    if (usd === undefined) return undefined;
    const paidInToken =
        feeToken && feeAmount && !isPerpsDollar(feeToken) && feeToken.symbol !== 'USD';
    return {
        labelKey: 'perps_confirm_fee',
        value: formatPerpsUsd(usd),
        sub: paidInToken
            ? `≈ ${formatHistoryAmount(feeAmount, feeToken.decimals)} ${displayTokenSymbol(
                  feeToken
              )}`
            : undefined
    };
}

/**
 * The figures of a position event, in the native order. A close adds its
 * close price, size, result and funding; an add shows its size; an open
 * only its entry and fee.
 */
export function perpsEventRows(
    activity: MultichainActivity,
    kind: PerpsPositionEventKind,
    sizeDecimals: number | undefined
): PerpsDetailRow[] {
    const meta = perpsMetaOf(activity);
    const closing = isPerpsClosingKind(kind);
    const rows: PerpsDetailRow[] = [];

    const entry = finite(meta.entryPrice);
    if (entry) rows.push({ labelKey: 'perps_confirm_entry_price', value: formatPerpsPrice(entry) });

    const close = finite(meta.closePrice);
    if (closing && close) {
        rows.push({
            labelKey: 'multichain_history_perps_close_price',
            value: formatPerpsPrice(close)
        });
    }

    const sizeUsd = finite(meta.sizeUsd);
    if ((closing || kind === 'increased') && sizeUsd) {
        const base = finite(meta.size);
        rows.push({
            labelKey: 'perps_confirm_size',
            value: formatPerpsUsd(sizeUsd),
            sub: base
                ? `≈ ${formatPerpsToken(
                      base,
                      meta.symbol ?? '',
                      sizeDecimals ?? FALLBACK_SIZE_DECIMALS
                  )}`
                : undefined
        });
    }

    const resultPct = finite(meta.resultPct);
    if (closing && resultPct) {
        rows.push({
            labelKey: resultPct.gte(0)
                ? 'multichain_history_perps_profit'
                : 'multichain_history_perps_loss',
            value: formatPerpsSignedPercent(resultPct)
        });
    }

    const fee = feeRow(activity);
    if (fee) rows.push(fee);

    const funding = finite(meta.fundingUsd);
    if (activity.activityType === 'perps.position_closed' && funding) {
        rows.push({ labelKey: 'perps_funding', value: formatPerpsSignedUsd(funding) });
    }

    return rows;
}

export interface PerpsFundingLeg {
    token: MultichainActivityAsset;
    raw: string;
    usd?: number;
    positive: boolean;
    /** The perps balance side, in USDC; the other leg is the wallet's token. */
    isPerpsBalance: boolean;
}

/**
 * The perps balance leg in USDC, and the token on the wallet's side when the
 * backend sends it: a withdrawal's payout, a deposit's source. They read
 * outgoing first. A deposit from USDC would only repeat the balance leg, so
 * it shows one line.
 */
export function perpsFundingLegs(
    activity: MultichainActivity,
    kind: 'deposit' | 'withdrawal'
): PerpsFundingLeg[] {
    const isCredit = kind === 'deposit';
    const hasIn = Boolean(activity.inToken && activity.inAmount);
    const hasOut = Boolean(activity.outToken && activity.outAmount);
    const isIncoming = isCredit ? !(hasOut && !hasIn) : hasIn && !hasOut;

    const perpsToken = isIncoming ? activity.inToken : activity.outToken;
    const perpsRaw = isIncoming ? activity.inAmount : activity.outAmount;
    if (!perpsToken || !perpsRaw) return [];
    const perpsLeg: PerpsFundingLeg = {
        token: perpsToken,
        raw: perpsRaw,
        usd: isIncoming ? activity.inAmountUsd : activity.outAmountUsd,
        positive: isCredit,
        isPerpsBalance: true
    };

    const walletToken = isCredit ? activity.outToken : activity.inToken;
    const walletRaw = isCredit ? activity.outAmount : activity.inAmount;
    const repeatsPerpsLeg =
        walletToken !== undefined &&
        (isCredit
            ? isPerpsDollar(walletToken)
            : walletToken.assetId.toLowerCase() === perpsToken.assetId.toLowerCase());
    const walletLeg: PerpsFundingLeg | undefined =
        walletToken && walletRaw && isCredit === isIncoming && !repeatsPerpsLeg
            ? {
                  token: walletToken,
                  raw: walletRaw,
                  usd: isCredit ? activity.outAmountUsd : activity.inAmountUsd,
                  positive: !isCredit,
                  isPerpsBalance: false
              }
            : undefined;

    const legs = isCredit ? [walletLeg, perpsLeg] : [perpsLeg, walletLeg];
    return legs.filter((leg): leg is PerpsFundingLeg => leg !== undefined);
}

/** The dollar line under the amounts: the last leg's value, signed. */
export function perpsFundingFiat(leg: PerpsFundingLeg | undefined): string | undefined {
    if (!leg) return undefined;
    const usd = legUsd(leg.token, leg.raw, leg.usd);
    if (usd === undefined) return undefined;
    const value = new BigNumber(usd).abs();
    return formatPerpsSignedUsd(leg.positive ? value : value.negated());
}
