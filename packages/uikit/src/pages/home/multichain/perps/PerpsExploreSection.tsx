import { FC, useState } from 'react';

import { PerpsMarketsSort } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { usePerpsTradingDataErrorReport } from '../../../../hooks/analytics/perps';
import { useTranslation } from '../../../../hooks/translation';
import { usePerpsMarkets } from '../../../../state/perps/usePerpsMarkets';
import { ListTitle } from '../ListTitle';
import { PerpsMarketList } from './PerpsMarketList';
import { PerpsSortPill } from './PerpsSortPill';

/** Perps Home's market catalog: the `Explore Perps` title, its sort and the list. */
export const PerpsExploreSection: FC<{ onOpenSearch: () => void }> = ({ onOpenSearch }) => {
    const { t } = useTranslation();
    const [sort, setSort] = useState<PerpsMarketsSort>('volume');
    const { items, isError, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } =
        usePerpsMarkets({ search: '', sort });
    usePerpsTradingDataErrorReport('markets', items === undefined && isError);

    return (
        <section>
            <ListTitle
                title={t('perps_explore')}
                onClick={onOpenSearch}
                right={<PerpsSortPill value={sort} onChange={setSort} placement="inline" />}
            />
            <PerpsMarketList
                markets={items}
                isError={isError}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                fetchNextPage={fetchNextPage}
                refetch={refetch}
                from="home"
            />
        </section>
    );
};
