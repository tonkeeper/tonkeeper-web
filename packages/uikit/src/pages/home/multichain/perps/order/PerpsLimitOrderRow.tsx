import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { TokenCell } from '../../TokenCell';
import { TokenImage } from '../../TokenImage';
import { PerpsTag } from '../PerpsTag';
import { perpsOrderAutoCloseParts } from './perpsLimitOrderText';

/** Caps the amounts column, so a long amount cannot push the ticker and its tags out of the row. */
const AMOUNT_CLASS = 'block max-w-[160px] truncate';

/**
 * One resting limit order: market, leverage and side with the auto close
 * placed with it, the margin it holds and its limit price.
 */
export const PerpsLimitOrderRow: FC<{
    item: PerpsPortfolioOrder;
    /** The market's icon; the placeholder without one. */
    image?: string;
    onClick?: () => void;
}> = ({ item, image, onClick }) => {
    const { t } = useTranslation();
    const { order } = item;
    const autoClose = perpsOrderAutoCloseParts(order, t);
    return (
        <TokenCell
            onClick={onClick}
            icon={<TokenImage src={image} className="size-11 bg-backgroundContentTint" />}
            title={item.symbol}
            titleExtras={
                <>
                    {item.leverage !== undefined && (
                        <PerpsTag>{formatPerpsLeverage(item.leverage)}</PerpsTag>
                    )}
                    <PerpsTag tone={order.side === 'long' ? 'up' : 'down'}>
                        {t(order.side === 'long' ? 'perps_long' : 'perps_short')}
                    </PerpsTag>
                </>
            }
            subtitle={
                autoClose.length > 0 ? (
                    // TP and SL go onto two lines when one line does not hold both.
                    <span className="flex flex-wrap whitespace-normal">
                        {autoClose.map((part, index) => (
                            <span key={part} className="whitespace-nowrap">
                                {part}
                                {index < autoClose.length - 1 && <>&nbsp;·&nbsp;</>}
                            </span>
                        ))}
                    </span>
                ) : undefined
            }
            rightPrimary={
                <span className={AMOUNT_CLASS}>
                    {item.marginUsd !== undefined ? formatPerpsUsd(item.marginUsd) : '—'}
                </span>
            }
            rightSecondary={
                <span className={AMOUNT_CLASS}>
                    {t('perps_limit_order_subtitle', {
                        price: formatPerpsPrice(order.limitPrice)
                    })}
                </span>
            }
        />
    );
};
