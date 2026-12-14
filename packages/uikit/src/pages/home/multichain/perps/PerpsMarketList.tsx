import { FC, useMemo } from 'react';

import {
    perpsMarketTicker,
    PerpsMarketSummary
} from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { InlineRetryRow } from '../../../../components/shared/InlineRetryRow';
import { PerpsMarketFrom } from '../../../../hooks/analytics/perps';
import { useFetchNext } from '../../../../hooks/useFetchNext';
import { useTranslation } from '../../../../hooks/translation';
import { Loader, SkeletonScope } from '../../../../primitives';
import { useOpenPerpsMarket } from '../../../../state/perps/perpsEntry';
import { usePerpsMarkPrices } from '../../../../state/perps/usePerpsMarkPrices';
import { PLACEHOLDER_PERPS_MARKETS } from '../multichain-placeholders';
import { PerpsMarketRow } from './PerpsMarketRow';

/**
 * The card of market rows shared by Perps Home and search, with live mark
 * prices and the next page loading as the end of the list scrolls into view.
 * Rows keep the server's order: a price tick updates a row in place, and the
 * order changes only when the list itself is fetched again.
 */
export const PerpsMarketList: FC<{
    markets: PerpsMarketSummary[] | undefined;
    isError: boolean;
    hasNextPage?: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => void;
    refetch: () => void;
    /** What the market pages these rows open are reported as opened from. */
    from: PerpsMarketFrom;
}> = ({ markets, isError, hasNextPage, isFetchingNextPage, fetchNextPage, refetch, from }) => {
    const { t } = useTranslation();
    const openMarket = useOpenPerpsMarket();
    const isLoading = markets === undefined && !isError;
    const rows = markets ?? PLACEHOLDER_PERPS_MARKETS;

    const tickers = useMemo(
        () => (markets ?? []).map(market => perpsMarketTicker(market.symbol)),
        [markets]
    );
    const markPrices = usePerpsMarkPrices(tickers);

    // A failed page must not re-arm the observer: the sentinel would still be
    // in view and refire the same request. Retry is the only way on.
    const setSentinel = useFetchNext(hasNextPage && !isError, isFetchingNextPage, fetchNextPage);

    if (markets === undefined && isError) {
        return (
            <div className="rounded-medium bg-backgroundContent">
                <InlineRetryRow text={t('perps_markets_load_failed')} onRetry={refetch} />
            </div>
        );
    }

    return (
        <SkeletonScope loading={isLoading}>
            <div className="overflow-hidden rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                {rows.map((market, idx) => (
                    <div
                        key={market.marketId}
                        className={
                            idx === 0
                                ? undefined
                                : 'relative before:absolute before:left-4 before:right-0 before:top-0 before:border-t before:border-separatorCommon'
                        }
                    >
                        <PerpsMarketRow
                            market={market}
                            markPrice={markPrices[perpsMarketTicker(market.symbol)]}
                            onClick={() => openMarket(market.marketId, from)}
                        />
                    </div>
                ))}
                <div ref={setSentinel} aria-hidden />
                {isFetchingNextPage && (
                    <div className="flex justify-center py-4">
                        <Loader size="small" />
                    </div>
                )}
                {isError && !isFetchingNextPage && (
                    <InlineRetryRow onRetry={hasNextPage ? fetchNextPage : refetch} />
                )}
            </div>
        </SkeletonScope>
    );
};
