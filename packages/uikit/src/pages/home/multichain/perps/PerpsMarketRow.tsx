import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsUsdShort
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketSummary } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { ChainChip } from '../../../../primitives';
import { useTranslation } from '../../../../hooks/translation';
import { diffColorClass } from '../multichain-utils';
import { TokenCell } from '../TokenCell';
import { TokenImage } from '../TokenImage';

/**
 * One market of the Perps lists: ticker with its max-leverage tag, 24h
 * volume, the live mark price and the 24h change. `markPrice` replaces the
 * catalog's snapshot price as soon as the feed has one.
 */
export const PerpsMarketRow: FC<{
    market: PerpsMarketSummary;
    markPrice?: string;
    onClick?: () => void;
}> = ({ market, markPrice, onClick }) => {
    const { t } = useTranslation();
    const price = markPrice ?? market.price;
    const change = market.change24hPercent;

    return (
        <TokenCell
            onClick={onClick}
            icon={<TokenImage src={market.image} className="size-11 bg-backgroundContentTint" />}
            title={market.symbol}
            titleExtras={
                market.maxLeverage > 0 && (
                    <ChainChip label={formatPerpsLeverage(market.maxLeverage)} />
                )
            }
            subtitle={
                market.volume24h !== undefined
                    ? t('perps_volume_pattern', { value: formatPerpsUsdShort(market.volume24h) })
                    : undefined
            }
            rightPrimary={price !== undefined ? formatPerpsPrice(price) : undefined}
            rightSecondary={
                change !== undefined && (
                    <span className={diffColorClass(change)}>{formatPerpsPriceChange(change)}</span>
                )
            }
        />
    );
};
