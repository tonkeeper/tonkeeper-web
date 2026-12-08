import { useEffect, useMemo } from 'react';
import BigNumber from 'bignumber.js';

import { MultichainActivity } from '@tonkeeper/core/dist/service/multichainActivityService';
import {
    MultichainPerpsSide,
    perpsMetaOf
} from '@tonkeeper/core/dist/service/multichainPerpsActivity';
import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsSignedUsd,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { perpsMarketIdFromAssetId } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { useTranslation } from '../../../../../hooks/translation';
import { useMultichainActivity } from '../../../../../state/multichain/useMultichainActivity';
import { perpsEventResultUsd } from '../../history/perps-history-detail-utils';

type OperationKind = 'opened' | 'added' | 'reduced' | 'closed';

const KIND_OF: Partial<Record<MultichainActivity['activityType'], OperationKind>> = {
    'perps.position_opened': 'opened',
    'perps.position_increased': 'added',
    'perps.position_reduced': 'reduced',
    'perps.position_closed': 'closed'
};

/** One trade of the account on the chart's market, with its figures ready to show. */
export interface PerpsChartOperation {
    id: string;
    timestamp: number;
    /** A long opened or added to, or a short reduced or closed. */
    buy: boolean;
    /** `Reduced long`. */
    title: string;
    /** `0.0005 BTC`. */
    size?: string;
    /** `+0.0005 BTC` for size put on the position, `−0.0005 BTC` for size taken off it. */
    sizeChange?: string;
    price?: string;
    amount?: string;
    leverage?: string;
    /** Set for an operation that takes size off the position. */
    pnl?: { text: string; positive: boolean };
}

const finite = (value: string | undefined): BigNumber | undefined => {
    const bn = new BigNumber(value ?? NaN);
    return bn.isFinite() && !bn.isZero() ? bn : undefined;
};

const TITLE_KEY: Record<OperationKind, Record<MultichainPerpsSide, string>> = {
    opened: { long: 'perps_chart_op_opened_long', short: 'perps_chart_op_opened_short' },
    added: { long: 'perps_chart_op_added_long', short: 'perps_chart_op_added_short' },
    reduced: { long: 'perps_chart_op_reduced_long', short: 'perps_chart_op_reduced_short' },
    closed: { long: 'perps_chart_op_closed_long', short: 'perps_chart_op_closed_short' }
};

/** A market that has not told its size precision yet shows this many base decimals. */
const FALLBACK_SIZE_DECIMALS = 6;
const MAX_PAGES = 5;
const MINUS = '−';

export interface PerpsChartOperationsMarket {
    marketId: number;
    /** The base asset, which sizes are counted in. */
    symbol: string;
    sizeDecimals?: number;
}

/**
 * The account's confirmed trades on one market, newest first, for the
 * chart's operation markers; none without a market. Older pages are read
 * until they reach back to `since`, the first bar on screen, up to a few
 * pages.
 */
export const usePerpsChartOperations = (
    market: PerpsChartOperationsMarket | undefined,
    since: number | undefined
): readonly PerpsChartOperation[] => {
    const { t } = useTranslation();
    const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useMultichainActivity(
        { market: market?.marketId, showPerps: true },
        { enabled: market !== undefined }
    );
    const symbol = market?.symbol ?? '';
    const sizeDecimals = market?.sizeDecimals;

    const pages = data?.pages;
    const lastPage = pages?.[pages.length - 1]?.activities;
    const oldest = lastPage?.[lastPage.length - 1]?.blockTimeMs;
    useEffect(() => {
        if (
            since !== undefined &&
            oldest !== undefined &&
            oldest > since &&
            hasNextPage &&
            !isFetchingNextPage &&
            (pages?.length ?? 0) < MAX_PAGES
        ) {
            fetchNextPage();
        }
    }, [since, oldest, hasNextPage, isFetchingNextPage, pages?.length, fetchNextPage]);

    const marketId = market?.marketId;
    return useMemo(() => {
        if (marketId === undefined) return [];
        const decimals = sizeDecimals ?? FALLBACK_SIZE_DECIMALS;
        return (pages ?? []).flatMap(page =>
            page.activities.flatMap((activity, index): PerpsChartOperation[] => {
                const kind = KIND_OF[activity.activityType];
                const meta = perpsMetaOf(activity);
                // The feed keeps the previous market's page while the next one loads.
                const ownMarket =
                    meta.assetId === undefined ||
                    perpsMarketIdFromAssetId(meta.assetId) === marketId;
                if (!kind || !meta.side || !ownMarket || activity.status !== 'confirmed') {
                    return [];
                }

                const putOn = kind === 'opened' || kind === 'added';
                const base = finite(meta.size)?.abs();
                const notional = finite(meta.sizeUsd)?.abs();
                const fillPrice =
                    base && notional
                        ? notional.div(base)
                        : finite(putOn ? meta.entryPrice : meta.closePrice);
                const size = base && formatPerpsToken(base, symbol, decimals);
                const leverage = finite(meta.leverage);
                const pnl = putOn ? undefined : perpsEventResultUsd(activity);

                return [
                    {
                        id: activity.txIds[0] ?? `${activity.blockTimeMs}-${index}`,
                        timestamp: activity.blockTimeMs,
                        buy: putOn === (meta.side === 'long'),
                        title: t(TITLE_KEY[kind][meta.side]),
                        size,
                        sizeChange: size && `${putOn ? '+' : MINUS}${size}`,
                        price: fillPrice && formatPerpsPrice(fillPrice),
                        amount: notional && formatPerpsUsd(notional),
                        leverage: leverage && formatPerpsLeverage(leverage),
                        pnl:
                            pnl === undefined
                                ? undefined
                                : { text: formatPerpsSignedUsd(pnl), positive: pnl >= 0 }
                    }
                ];
            })
        );
    }, [marketId, pages, symbol, sizeDecimals, t]);
};
