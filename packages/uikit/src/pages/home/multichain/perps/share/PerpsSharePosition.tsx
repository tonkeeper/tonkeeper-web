import { FC, useState } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceChange
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useDateTimeFormat } from '../../../../../hooks/useDateTimeFormat';
import { useTranslation } from '../../../../../hooks/translation';
import { PerpsShareSheet } from './PerpsShareSheet';

/**
 * The share sheet of an open position: its result on the margin, entry and
 * current prices, and the time. The price and the time are the ones at
 * opening, so the card is not drawn again on every tick.
 */
export const PerpsSharePosition: FC<{
    isOpen: boolean;
    onClose: () => void;
    position: PerpsPositionSummary;
    /** The market's name and icon. */
    name: string;
    image?: string;
    /** The live mark price; the position's own is used until one arrives. */
    markPrice?: number;
    /** The time on the card; now when unset. */
    at?: number;
}> = ({ isOpen, onClose, position, name, image, markPrice, at }) => {
    const { t } = useTranslation();
    const formatDate = useDateTimeFormat();
    const [openedAt] = useState(() => at ?? Date.now());
    const liveMark = markPrice ?? position.markPrice;
    const [openedMark, setOpenedMark] = useState(liveMark);
    if (openedMark === undefined && liveMark !== undefined) setOpenedMark(liveMark);
    const mark = openedMark ?? liveMark;
    const roi =
        position.roiPercent ??
        (position.marginUsd > 0 ? (position.unrealizedPnlUsd / position.marginUsd) * 100 : 0);
    const side = t(position.side === 'long' ? 'perps_long' : 'perps_short');

    return (
        <PerpsShareSheet
            isOpen={isOpen}
            onClose={onClose}
            fileName={`keeper-${position.symbol}-${position.side}`.toLowerCase()}
            content={{
                name,
                image,
                tags: [
                    ...(position.leverage !== undefined
                        ? [formatPerpsLeverage(position.leverage)]
                        : []),
                    side
                ],
                result: formatPerpsPriceChange(roi),
                tone: roi < 0 ? 'down' : 'up',
                items: [
                    { label: t('perps_chart_entry'), value: formatPerpsPrice(position.entryPrice) },
                    ...(mark
                        ? [{ label: t('perps_share_current'), value: formatPerpsPrice(mark) }]
                        : []),
                    {
                        label: t('perps_share_date'),
                        value: formatDate(openedAt, {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                        })
                    }
                ]
            }}
        />
    );
};
