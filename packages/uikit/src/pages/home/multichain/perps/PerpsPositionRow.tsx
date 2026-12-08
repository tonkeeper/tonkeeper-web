import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { diffColorClass } from '../multichain-utils';
import { TokenCell } from '../TokenCell';
import { TokenImage } from '../TokenImage';
import { PerpsTag } from './PerpsTag';

/** Caps the amounts column, so a long amount cannot push the ticker and its tags out of the row. */
const AMOUNT_CLASS = 'block max-w-[160px] truncate';

const signedUsd = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPerpsUsd(Math.abs(value))}`;

/** One open position: market, leverage and side, what it is worth and its profit or loss. */
export const PerpsPositionRow: FC<{
    position: PerpsPositionSummary;
    /** The market's icon; the placeholder without one. */
    image?: string;
    onClick?: () => void;
}> = ({ position, image, onClick }) => {
    const { t } = useTranslation();
    return (
        <TokenCell
            onClick={onClick}
            icon={<TokenImage src={image} className="size-11 bg-backgroundContentTint" />}
            title={position.symbol}
            titleExtras={
                <>
                    {position.leverage !== undefined && (
                        <PerpsTag>{formatPerpsLeverage(position.leverage)}</PerpsTag>
                    )}
                    <PerpsTag tone={position.side === 'long' ? 'up' : 'down'}>
                        {t(position.side === 'long' ? 'perps_long' : 'perps_short')}
                    </PerpsTag>
                </>
            }
            rightPrimary={
                <span className={AMOUNT_CLASS}>{formatPerpsUsd(position.equityUsd)}</span>
            }
            rightSecondary={
                <span
                    className={cn(AMOUNT_CLASS, diffColorClass(String(position.unrealizedPnlUsd)))}
                >
                    {signedUsd(position.unrealizedPnlUsd)}
                </span>
            }
        />
    );
};
