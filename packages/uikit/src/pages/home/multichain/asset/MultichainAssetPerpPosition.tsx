import { FC } from 'react';

import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    isPerpsMarketListed,
    perpsMarketIdFromAssetId
} from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { TradingPerpMarketLink } from '@tonkeeper/core/dist/service/tradingService';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import { perpsMarketPath } from '../../../../libs/routes';
import { useSkeletonMask } from '../../../../primitives';
import { useOpenPerps } from '../../../../state/perps/perpsEntry';
import { usePerpsAccount } from '../../../../state/perps/usePerpsAccount';
import { ListTitle } from '../ListTitle';
import { PerpsIconBadge } from '../perps/PerpsIconBadge';
import { TokenCell } from '../TokenCell';

export interface MultichainAssetPerpMarket {
    marketId: number;
    maxLeverage?: number;
}

/**
 * The first linked market that is a Lighter market the signed config lists,
 * as native picks it.
 */
export const firstPerpMarket = (
    links: TradingPerpMarketLink[] | undefined,
    signedSymbols: ReadonlyMap<number, string> | undefined
): MultichainAssetPerpMarket | undefined => {
    for (const link of links ?? []) {
        const marketId = perpsMarketIdFromAssetId(link.id);
        const listed =
            marketId !== undefined &&
            (!signedSymbols ||
                (link.marketIndex === marketId &&
                    isPerpsMarketListed(signedSymbols, marketId, link.symbol)));
        if (listed) return { marketId, maxLeverage: link.maxLeverage };
    }
    return undefined;
};

const NewTag: FC = () => {
    const { t } = useTranslation();
    return (
        <span className="relative shrink-0 overflow-hidden rounded px-[5px] pb-[3.5px] pt-[2.5px] text-[10px] font-medium uppercase leading-[14px] tracking-[0.1px] text-textAccent">
            <span className="absolute inset-0 bg-textAccent opacity-[0.16]" />
            <span className="relative">{t('wallet_asset_favorites_new_badge')}</span>
        </span>
    );
};

const PerpPositionSkeleton: FC = () => {
    const mask = useSkeletonMask(true);
    return (
        <div className="flex items-center gap-4 p-4">
            <span {...mask({ w: 44, h: 44, r: 22 })} className="block shrink-0" />
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <span {...mask({ w: 65, h: 12, r: 8 })} className="block" />
                <span {...mask({ w: 41, h: 12, r: 8 })} className="block" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
                <span {...mask({ w: 65, h: 12, r: 8 })} className="block" />
                <span {...mask({ w: 53, h: 12, r: 8 })} className="block" />
            </div>
        </div>
    );
};

/**
 * `Perp position` on a spot asset page whose underlying has a perp market:
 * the way into that market. Masked while the Perps account resolves, since
 * an account with a position on this market gets the position here instead.
 */
export const MultichainAssetPerpPosition: FC<{
    symbol: string;
    market: MultichainAssetPerpMarket;
}> = ({ symbol, market }) => {
    const { t } = useTranslation();
    const openPerps = useOpenPerps();
    const { data: account } = usePerpsAccount();

    return (
        <section className="flex flex-col px-4 pb-4">
            <ListTitle title={t('wallet_asset_perp_position')} />
            <div className="overflow-hidden rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                {account === undefined ? (
                    <PerpPositionSkeleton />
                ) : (
                    <TokenCell
                        onClick={() => openPerps(perpsMarketPath(market.marketId), 'asset_page')}
                        icon={<PerpsIconBadge />}
                        title={t('wallet_asset_trade_perps', { symbol })}
                        titleExtras={<NewTag />}
                        subtitle={
                            market.maxLeverage
                                ? t('wallet_asset_perp_leverage_caption', {
                                      leverage: formatPerpsLeverage(market.maxLeverage)
                                  })
                                : undefined
                        }
                        accessory={
                            <IcChevronRight16 className="size-4 shrink-0 text-iconTertiary" />
                        }
                    />
                )}
            </div>
        </section>
    );
};
