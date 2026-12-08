import { FC } from 'react';

import {
    formatPerpsPriceChange,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { perpsPositionsTotal } from '@tonkeeper/core/dist/service/perps/perpsPositions';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { ListTitle } from '../ListTitle';
import { diffColorClass } from '../multichain-utils';
import { PerpsPositionRow } from './PerpsPositionRow';

const signedUsd = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPerpsUsd(Math.abs(value))}`;

/**
 * `Open positions` on Perps Home: what the positions are worth together with
 * their profit or loss, then one row per position that opens its market.
 * Renders nothing without a position.
 */
export const PerpsOpenPositions: FC<{
    positions: readonly PerpsPositionSummary[];
    /** Market icons by market id; a market without one shows the placeholder. */
    images?: Record<number, string | undefined>;
    onOpen?: (marketId: number) => void;
}> = ({ positions, images, onOpen }) => {
    const { t } = useTranslation();
    if (positions.length === 0) return null;
    const total = perpsPositionsTotal(positions);

    return (
        <section className="flex flex-col">
            <ListTitle title={t('perps_open_positions')} />
            <div className="overflow-hidden rounded-medium bg-backgroundContent">
                <div className="flex flex-col border-b border-separatorCommon p-4">
                    <span className="text-body2 text-textSecondary">{t('perps_total_amount')}</span>
                    <span className="truncate text-h2 text-textPrimary">
                        {formatPerpsUsd(total.equityUsd)}
                    </span>
                    <span
                        className={cn(
                            'flex gap-2 whitespace-nowrap text-body2',
                            diffColorClass(String(total.pnlUsd))
                        )}
                    >
                        <span className="min-w-0 truncate">{signedUsd(total.pnlUsd)}</span>
                        <span className="min-w-0 truncate opacity-[0.48]">
                            {formatPerpsPriceChange(total.roiPercent)}
                        </span>
                    </span>
                </div>
                {positions.map(position => (
                    <PerpsPositionRow
                        key={position.positionId}
                        position={position}
                        image={images?.[position.marketId]}
                        onClick={onOpen && (() => onOpen(position.marketId))}
                    />
                ))}
            </div>
        </section>
    );
};
