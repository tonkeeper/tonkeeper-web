import { useMemo } from 'react';
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';

import {
    getPerpsMarketDetails,
    getPerpsMarkets,
    isPerpsMarketListed,
    PERPS_MARKET_DETAILS_LIFETIME_MS,
    PerpsMarketDetails,
    PerpsMarketsPage,
    PerpsMarketsSort,
    PerpsMarketSummary,
    perpsSignedSymbols
} from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { TradingAssetsFilter } from '@tonkeeper/core/dist/service/tradingService';

import { useTranslation } from '../../hooks/translation';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { QueryKey } from '../../libs/queryKey';
import { usePerpsSecurityConfig } from './usePerpsDeposit';

/**
 * The markets the signed config lists, as far as it has been read: the
 * catalog does not wait for it and shows every market as served until then.
 */
export const usePerpsSignedSymbols = () => {
    const { security } = usePerpsSecurityConfig();
    return useMemo(() => perpsSignedSymbols(security), [security]);
};

const listedOnly = (
    markets: PerpsMarketSummary[],
    signedSymbols: ReadonlyMap<number, string> | undefined
) => markets.filter(market => isPerpsMarketListed(signedSymbols, market.marketId, market.symbol));

/** The `tab=perpetuals` catalog, a page at a time. */
export const usePerpsMarkets = ({
    search,
    sort,
    filter
}: {
    search: string;
    sort: PerpsMarketsSort;
    filter?: TradingAssetsFilter;
}) => {
    const debouncedSearch = useDebouncedValue(search, 250);
    const signedSymbols = usePerpsSignedSymbols();

    const query = useInfiniteQuery<PerpsMarketsPage, Error>(
        [QueryKey.perpsMarkets, debouncedSearch, sort, filter],
        ({ pageParam }) =>
            getPerpsMarkets({
                query: debouncedSearch,
                sort,
                filter,
                cursor: pageParam as string | undefined
            }),
        {
            getNextPageParam: last => last.nextCursor,
            keepPreviousData: true,
            refetchOnWindowFocus: false,
            retry: false
        }
    );

    const items = useMemo(
        () => query.data?.pages.flatMap(page => listedOnly(page.items, signedSymbols)),
        [query.data?.pages, signedSymbols]
    );

    return { ...query, items };
};

const TRENDING_MARKETS_COUNT = 8;
/** The catalog rejects a smaller `page_size` with a 400. */
const CATALOG_MIN_PAGE_SIZE = 10;

/**
 * The most traded markets for the Trade tab's shelf. No `staleTime`, so the
 * shelf reloads each time the tab mounts and when the window regains focus.
 */
export const usePerpsTrendingMarkets = () => {
    const signedSymbols = usePerpsSignedSymbols();
    return useQuery<PerpsMarketSummary[], Error>(
        [QueryKey.perpsMarkets, 'trending'],
        async () => {
            const page = await getPerpsMarkets({
                sort: 'volume',
                pageSize: CATALOG_MIN_PAGE_SIZE
            });
            return page.items;
        },
        {
            retry: false,
            select: markets => listedOnly(markets, signedSymbols).slice(0, TRENDING_MARKETS_COUNT)
        }
    );
};

/**
 * Rules and metadata of one market. `null` when the asset isn't a Lighter
 * market, or is one the signed config does not list: react-query fails a
 * query that resolves to `undefined`.
 */
export const usePerpsMarketDetails = (marketId: number | undefined) => {
    const {
        i18n: { language }
    } = useTranslation();
    const signedSymbols = usePerpsSignedSymbols();

    return useQuery<PerpsMarketDetails | null, Error>(
        [QueryKey.perpsMarketDetails, marketId, language],
        async () => (await getPerpsMarketDetails({ marketId: marketId!, lang: language })) ?? null,
        {
            enabled: marketId !== undefined,
            staleTime: PERPS_MARKET_DETAILS_LIFETIME_MS,
            keepPreviousData: true,
            refetchOnWindowFocus: false,
            select: details =>
                details && isPerpsMarketListed(signedSymbols, marketId!, details.market.symbol)
                    ? details
                    : null
        }
    );
};

/**
 * The icons of the given markets by market id, read through the same cache
 * as the market pages. A market is missing until its details arrive.
 */
export const usePerpsMarketImages = (marketIds: readonly number[]): Record<number, string> => {
    const {
        i18n: { language }
    } = useTranslation();

    const results = useQueries({
        queries: marketIds.map(marketId => ({
            queryKey: [QueryKey.perpsMarketDetails, marketId, language],
            queryFn: async () =>
                (await getPerpsMarketDetails({ marketId, lang: language })) ?? null,
            staleTime: PERPS_MARKET_DETAILS_LIFETIME_MS,
            refetchOnWindowFocus: false
        }))
    });

    const images: Record<number, string> = {};
    marketIds.forEach((marketId, index) => {
        const image = (results[index]?.data as PerpsMarketDetails | null | undefined)?.image;
        if (image) images[marketId] = image;
    });
    return images;
};
