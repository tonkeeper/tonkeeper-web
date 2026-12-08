import { FC } from 'react';

import { TradingAssetsFilter, TradingAssetsTab } from '@tonkeeper/core/dist/service/tradingService';

import { useTranslation } from '../../../../hooks/translation';
import { FilterChips } from '../FilterChips';

export type CryptoCatalogCategory =
    | 'all'
    | 'tokens'
    | 'commodities'
    | 'stocks'
    | 'etfs'
    | 'perpetuals';

/** The asset classes a trading list can be narrowed to, in chip order. */
export const ASSET_CLASS_FILTERS: { value: TradingAssetsFilter; labelKey: string }[] = [
    { value: 'all', labelKey: 'perps_filter_all' },
    { value: 'tokens', labelKey: 'perps_filter_tokens' },
    { value: 'commodities', labelKey: 'perps_filter_commodities' },
    { value: 'stocks', labelKey: 'perps_filter_stocks' },
    { value: 'etfs', labelKey: 'perps_filter_etfs' }
];

const CATEGORIES: { value: CryptoCatalogCategory; labelKey: string }[] = [
    ...ASSET_CLASS_FILTERS,
    { value: 'perpetuals', labelKey: 'perps_title' }
];

export const catalogCategoryFromPreset = (
    tab: TradingAssetsTab | undefined,
    filter: TradingAssetsFilter | undefined
): CryptoCatalogCategory => {
    if (tab === 'perpetuals') return 'perpetuals';
    if (filter && filter !== 'all') return filter;
    return tab === 'tokens' ? 'tokens' : 'all';
};

/**
 * The catalog query behind a category. Asset classes are filters under the
 * `all` tab; perp markets mix into `All` only, so every other category stays
 * spot.
 */
export const catalogCategoryRequest = (
    category: CryptoCatalogCategory,
    perpsEnabled: boolean
): { tab: TradingAssetsTab; filter?: TradingAssetsFilter; showPerps: boolean } => {
    if (category === 'perpetuals') return { tab: 'perpetuals', showPerps: false };
    if (category === 'all') return { tab: 'all', showPerps: perpsEnabled };
    return { tab: 'all', filter: category, showPerps: false };
};

/** Asset-class chips of the Trade tab's catalog. `Perpetuals` shows only when the account has Perps. */
export const CryptoCatalogCategoryChips: FC<{
    value: CryptoCatalogCategory;
    onChange: (value: CryptoCatalogCategory) => void;
    perpsEnabled: boolean;
}> = ({ value, onChange, perpsEnabled }) => {
    const { t } = useTranslation();

    return (
        <FilterChips
            value={value}
            onChange={onChange}
            options={CATEGORIES.filter(c => perpsEnabled || c.value !== 'perpetuals').map(c => ({
                value: c.value,
                label: t(c.labelKey)
            }))}
        />
    );
};
