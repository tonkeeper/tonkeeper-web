import { FC } from 'react';

import { PerpsMarketsSort } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { useTranslation } from '../../../../hooks/translation';
import { SelectPill } from '../SelectPill';

const OPTIONS: { value: PerpsMarketsSort; labelKey: string }[] = [
    { value: 'volume', labelKey: 'wallet_asset_volume' },
    { value: 'priceChange', labelKey: 'perps_sort_price_change' },
    { value: 'openInterest', labelKey: 'perps_sort_open_interest' }
];

/**
 * The market sort. `inline` sits in the Explore Perps title row and opens
 * down; `floating` is pinned over the bottom of the search list and opens up.
 */
export const PerpsSortPill: FC<{
    value: PerpsMarketsSort;
    onChange: (sort: PerpsMarketsSort) => void;
    placement: 'inline' | 'floating';
}> = ({ value, onChange, placement }) => {
    const { t } = useTranslation();
    const options = OPTIONS.map(option => ({ value: option.value, label: t(option.labelKey) }));

    if (placement === 'inline') {
        return (
            <SelectPill
                value={value}
                options={options}
                onChange={onChange}
                menuPosition="below-end"
            />
        );
    }

    return (
        <div className="pointer-events-none sticky bottom-0 z-20 flex justify-center pb-6 pt-2">
            <div className="pointer-events-auto">
                <SelectPill
                    value={value}
                    options={options}
                    onChange={onChange}
                    variant="tertiary"
                    menuPosition="above-center"
                    menuWidth={220}
                    className="shadow-lg"
                />
            </div>
        </div>
    );
};
