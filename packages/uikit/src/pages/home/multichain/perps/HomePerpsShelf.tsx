import { FC } from 'react';

import { PerpsEntryPoint } from '@tonkeeper/core/dist/analytics/perps';
import { PerpsMarketSummary } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useAppContext } from '../../../../hooks/appContext';
import { formatFiatCurrency } from '../../../../hooks/balance';
import { useTranslation } from '../../../../hooks/translation';
import { useIsFullWidthMode } from '../../../../hooks/useIsFullWidthMode';
import IcWalletOutline16 from '../../../../icons/components/IcWalletOutline16';
import { cn } from '../../../../libs/css';
import { MultichainRoute, perpsMarketPath } from '../../../../libs/routes';
import { useMultichainWalletAssets } from '../../../../state/multichain/useMultichainWalletAssets';
import { usePerpsAccount } from '../../../../state/perps/usePerpsAccount';
import { useOpenPerps } from '../../../../state/perps/perpsEntry';
import { useIsPerpsEnabled } from '../../../../state/perps/usePerpsEnabled';
import {
    usePerpsMarketImages,
    usePerpsTrendingMarkets
} from '../../../../state/perps/usePerpsMarkets';
import { usePerpsPositions } from '../../../../state/perps/usePerpsPositions';
import { ListTitle } from '../ListTitle';
import { MoreAssetsButton } from '../MoreAssetsButton';
import { TokenImage } from '../TokenImage';
import { HomePerpsMarketCard } from './HomePerpsMarketCard';
import { PerpsPositionRow } from './PerpsPositionRow';

/**
 * The wallet home's Perpetuals block for a funded account: the perps
 * balance, then the positions nearest liquidation, or the trending markets
 * while there are none. As on iOS, open positions lead the page and the
 * market shelf follows Crypto, so the home mounts it in both places and each
 * shows only its own case. An account that has not deposited gets only the
 * promo banner.
 */
export const HomePerpsShelf: FC<{ compact: boolean; placement: 'positions' | 'markets' }> = ({
    compact,
    placement
}) => {
    const enabled = useIsPerpsEnabled();
    return enabled ? <FundedPerpsShelf compact={compact} placement={placement} /> : null;
};

const FundedPerpsShelf: FC<{ compact: boolean; placement: 'positions' | 'markets' }> = ({
    compact,
    placement
}) => {
    const { fiat } = useAppContext();
    const { data: account } = usePerpsAccount();
    const { data: markets } = usePerpsTrendingMarkets();
    const { data: portfolio } = useMultichainWalletAssets();
    const { data: positions = [] } = usePerpsPositions();
    const images = usePerpsMarketImages(positions.map(position => position.marketId));
    const perpsFiat = portfolio?.perpsFiat;
    const balance = perpsFiat && formatFiatCurrency(fiat, perpsFiat);

    if (account?.kind !== 'active') return null;
    if (positions.length > 0) {
        if (placement !== 'positions') return null;
        return (
            <HomePerpsPositionsSection
                compact={compact}
                positions={positions}
                images={images}
                balance={balance}
            />
        );
    }
    if (placement !== 'markets' || !markets?.length) return null;

    return <HomePerpsShelfSection compact={compact} markets={markets} balance={balance} />;
};

const HomePerpsTitle: FC<{ balance?: string; entry: PerpsEntryPoint }> = ({ balance, entry }) => {
    const { t } = useTranslation();
    const openPerps = useOpenPerps();
    return (
        <ListTitle
            title={t('perps_title')}
            onClick={() => openPerps(MultichainRoute.perps, entry)}
            right={
                balance && (
                    <span className="flex items-center gap-1.5 text-body2 text-textSecondary">
                        {balance}
                        <IcWalletOutline16 className="size-4" />
                    </span>
                )
            }
        />
    );
};

const SHOWN_POSITIONS = 3;

/** Nearest liquidation first: those are the positions that need a look. */
const liquidationDistance = (position: PerpsPositionSummary): number => {
    if (position.liquidationDistancePercent !== undefined) {
        return Math.abs(position.liquidationDistancePercent);
    }
    const mark = position.markPrice ?? position.entryPrice;
    return position.liquidationPrice > 0 && mark > 0
        ? Math.abs(mark - position.liquidationPrice) / mark
        : Infinity;
};

export const HomePerpsPositionsSection: FC<{
    compact: boolean;
    positions: readonly PerpsPositionSummary[];
    /** Market icons by market id; a market without one shows the placeholder. */
    images?: Record<number, string | undefined>;
    balance?: string;
}> = ({ compact, positions, images, balance }) => {
    const { t } = useTranslation();
    const openPerps = useOpenPerps();
    const sorted = [...positions].sort((a, b) => liquidationDistance(a) - liquidationDistance(b));
    const shown = sorted.slice(0, SHOWN_POSITIONS);
    const rest = sorted.slice(SHOWN_POSITIONS);

    return (
        <section className={cn('flex flex-col', !compact && 'pb-4')}>
            <HomePerpsTitle balance={balance} entry="main_positions" />
            <div className="overflow-hidden rounded-medium bg-backgroundContent">
                {shown.map(position => (
                    <PerpsPositionRow
                        key={position.positionId}
                        position={position}
                        image={images?.[position.marketId]}
                        onClick={() =>
                            openPerps(perpsMarketPath(position.marketId), 'main_positions')
                        }
                    />
                ))}
                {rest.length > 0 && (
                    <div className="border-t border-separatorCommon">
                        <MoreAssetsButton
                            label={t('perps_more_positions')}
                            previews={rest.map(position => (
                                <TokenImage
                                    key={position.positionId}
                                    src={images?.[position.marketId]}
                                    className="h-7 w-7"
                                />
                            ))}
                            onClick={() => openPerps(MultichainRoute.perps, 'main_positions')}
                        />
                    </div>
                )}
            </div>
        </section>
    );
};

export const HomePerpsShelfSection: FC<{
    compact: boolean;
    markets: PerpsMarketSummary[];
    balance?: string;
}> = ({ compact, markets, balance }) => {
    const desktop = useIsFullWidthMode();
    const openPerps = useOpenPerps();

    return (
        <section className={cn('flex flex-col', !compact && 'pb-4')}>
            <HomePerpsTitle balance={balance} entry="main_carousel" />
            <div
                className={cn(
                    'flex gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
                    // A phone scrolls the cards to the screen's edge; desktop keeps them in the column.
                    !desktop && '-mx-4 px-4'
                )}
            >
                {markets.map(market => (
                    <HomePerpsMarketCard
                        key={market.marketId}
                        market={market}
                        onClick={() => openPerps(perpsMarketPath(market.marketId), 'main_carousel')}
                    />
                ))}
            </div>
        </section>
    );
};
