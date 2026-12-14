import { FC, useState } from 'react';

import { PerpsMarketsSort } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { TradingAssetsFilter } from '@tonkeeper/core/dist/service/tradingService';

import { ModalCenterError, ModalCenterState } from '../../../../components/shared/ModalCenterState';
import { usePerpsTradingDataErrorReport } from '../../../../hooks/analytics/perps';
import { useTranslation } from '../../../../hooks/translation';
import IcExclamationmarkCircle28 from '../../../../icons/components/IcExclamationmarkCircle28';
import IcMagnifyingGlass28 from '../../../../icons/components/IcMagnifyingGlass28';
import { cn } from '../../../../libs/css';
import { MultichainRoute } from '../../../../libs/routes';
import { SearchField } from '../../../../primitives';
import { usePerpsMarkets } from '../../../../state/perps/usePerpsMarkets';
import { ASSET_CLASS_FILTERS } from '../catalog/CryptoCatalogCategories';
import { FilterChips } from '../FilterChips';
import { ListTitle } from '../ListTitle';
import { PerpsMarketList } from './PerpsMarketList';
import { PerpsScreenHeader } from './PerpsScreenHeader';
import { PerpsSortPill } from './PerpsSortPill';

/** Explore Perps: the whole market catalog with search, a category filter and the sort. */
export const PerpsSearchScreen: FC<{ compact: boolean }> = ({ compact }) => {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<TradingAssetsFilter>('all');
    const [sort, setSort] = useState<PerpsMarketsSort>('volume');
    const {
        items,
        isError,
        isPreviousData,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
        refetch
    } = usePerpsMarkets({ search, sort, filter });

    // Rows of the previous query stay masked until the new query answers, so
    // a list never shows results that do not match what is typed.
    const markets = isPreviousData ? undefined : items;
    const query = search.trim();
    const filterLabel =
        ASSET_CLASS_FILTERS.find(f => f.value === filter)?.labelKey ?? 'perps_filter_all';
    const showError = markets === undefined && isError;
    const showEmpty = markets?.length === 0;
    const listSource = query ? 'search' : 'markets';
    usePerpsTradingDataErrorReport(listSource, showError);

    const content = () => {
        if (showError) {
            return (
                <div className="pt-16">
                    <ModalCenterError icon={<IcExclamationmarkCircle28 />} onRetry={refetch} />
                </div>
            );
        }
        if (showEmpty) {
            return (
                <div className="pt-16">
                    <ModalCenterState
                        icon={<IcMagnifyingGlass28 />}
                        title={t('not_found_title')}
                        subtitle={
                            query ? t('search_no_results', { query }) : t('perps_search_no_markets')
                        }
                    />
                </div>
            );
        }
        return (
            <section>
                <ListTitle title={t(filter === 'all' ? 'perps_all_assets' : filterLabel)} />
                <PerpsMarketList
                    markets={markets}
                    isError={isError}
                    hasNextPage={hasNextPage}
                    isFetchingNextPage={isFetchingNextPage}
                    fetchNextPage={fetchNextPage}
                    refetch={refetch}
                    from={listSource}
                />
            </section>
        );
    };

    return (
        <div
            className={cn(
                'flex flex-col bg-backgroundPage',
                compact ? 'min-h-full' : 'min-h-screen'
            )}
        >
            <PerpsScreenHeader backTo={MultichainRoute.perps} title={t('perps_explore')} />
            <div className="px-4 pb-3">
                <SearchField
                    value={search}
                    onChange={setSearch}
                    autoFocus
                    placeholder={t('crypto_catalog_search_placeholder')}
                    className="!p-0"
                />
            </div>
            <div className="px-4 pb-2">
                <FilterChips
                    value={filter}
                    onChange={setFilter}
                    options={ASSET_CLASS_FILTERS.map(f => ({
                        value: f.value,
                        label: t(f.labelKey)
                    }))}
                />
            </div>
            <div className="flex-1 px-4">{content()}</div>
            {!showError && !showEmpty && (
                <PerpsSortPill value={sort} onChange={setSort} placement="floating" />
            )}
        </div>
    );
};
