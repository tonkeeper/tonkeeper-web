import { FC } from 'react';

import { TradingPerpMarket } from '@tonkeeper/core/dist/service/tradingService';
import {
    formatPerpsFunding,
    formatPerpsUsdShort
} from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../hooks/translation';
import { SkeletonScope } from '../../../../primitives';
import { ListTitle } from '../ListTitle';
import { MultichainDetailCell } from '../MultichainDetailCell';
import { PerpsHintedLabel } from './PerpsHintedLabel';
import { PerpsSkeletonValue } from './PerpsSkeletonValue';

/**
 * 24h volume, open interest and the hourly funding rate. Funding hides while
 * the venue has none. Unset `market` is the loading look: the labels with
 * their hints, and a bar for each value.
 */
export const PerpsMarketInfo: FC<{ market: TradingPerpMarket | undefined }> = ({ market }) => {
    const { t } = useTranslation();
    const rows = [
        {
            label: t('perps_volume_24h'),
            hint: t('perps_volume_24h_hint'),
            value: market && formatPerpsUsdShort(market.volume24hUsd),
            bar: 53
        },
        {
            label: t('perps_sort_open_interest'),
            hint: t('perps_open_interest_hint'),
            value: market && formatPerpsUsdShort(market.openInterestUsd),
            bar: 53
        },
        ...(!market || market.fundingRateHourly
            ? [
                  {
                      label: t('perps_funding'),
                      hint: t('perps_funding_hint'),
                      value: market?.fundingRateHourly
                          ? formatPerpsFunding(market.fundingRateHourly)
                          : undefined,
                      bar: 97
                  }
              ]
            : [])
    ];

    return (
        <SkeletonScope loading={false}>
            <section className="flex flex-col px-4 pb-4">
                <ListTitle title={t('perps_info')} />
                <div className="rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                    {rows.map((row, index) => (
                        <MultichainDetailCell
                            key={row.label}
                            label={<PerpsHintedLabel label={row.label} hint={row.hint} />}
                            value={row.value ?? <PerpsSkeletonValue w={row.bar} />}
                            last={index === rows.length - 1}
                        />
                    ))}
                </div>
            </section>
        </SkeletonScope>
    );
};
