import { FC } from 'react';

import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../hooks/translation';
import { MultichainRoute, perpsMarketPath } from '../../../../libs/routes';
import { ChainChip, SkeletonScope } from '../../../../primitives';
import { useOpenPerps } from '../../../../state/perps/perpsEntry';
import { usePerpsTrendingMarkets } from '../../../../state/perps/usePerpsMarkets';
import { ListTitle } from '../ListTitle';
import { PLACEHOLDER_PERPS_MARKETS } from '../multichain-placeholders';
import { TradeGridRows } from './TradeShelfSection';
import { TradeGridCell } from './TradeTokenGridCell';

const PLACEHOLDER_MARKETS = PLACEHOLDER_PERPS_MARKETS.slice(0, 8);

/**
 * "Trending Perpetuals": the most traded perp markets with their max leverage.
 * The title opens Perps, a cell opens its market. A failed load hides the
 * shelf rather than leaving a retry in the middle of the Trade tab.
 */
export const TradePerpsShelf: FC = () => {
    const { t } = useTranslation();
    const openPerps = useOpenPerps();
    const { data, isError } = usePerpsTrendingMarkets();

    // A failed refresh keeps the markets already on screen.
    if (data === undefined ? isError : data.length === 0) return null;

    return (
        <SkeletonScope loading={!data}>
            <section>
                <ListTitle
                    title={t('trade_perps_shelf_title')}
                    onClick={() => openPerps(MultichainRoute.perps, 'trade_tab')}
                />
                <div className="overflow-hidden rounded-2xl bg-backgroundContent py-2 [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                    <TradeGridRows
                        items={data ?? PLACEHOLDER_MARKETS}
                        getKey={market => market.marketId}
                        renderCell={market => (
                            <TradeGridCell
                                image={market.image}
                                title={market.symbol}
                                titleExtras={
                                    market.maxLeverage > 0 && (
                                        <ChainChip
                                            label={formatPerpsLeverage(market.maxLeverage)}
                                        />
                                    )
                                }
                                change24hPercent={market.change24hPercent}
                                onClick={() =>
                                    openPerps(perpsMarketPath(market.marketId), 'trade_tab')
                                }
                            />
                        )}
                    />
                </div>
            </section>
        </SkeletonScope>
    );
};
