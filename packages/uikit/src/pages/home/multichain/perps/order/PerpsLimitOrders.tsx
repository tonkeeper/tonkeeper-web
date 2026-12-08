import { FC } from 'react';

import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { ListTitle } from '../../ListTitle';
import { PerpsLimitOrderRow } from './PerpsLimitOrderRow';

/**
 * `Limit orders` on Perps Home: one row per resting order that opens its
 * market. Renders nothing without an order.
 */
export const PerpsLimitOrders: FC<{
    orders: readonly PerpsPortfolioOrder[];
    /** Market icons by market id; a market without one shows the placeholder. */
    images?: Record<number, string | undefined>;
    onOpen?: (marketId: number) => void;
}> = ({ orders, images, onOpen }) => {
    const { t } = useTranslation();
    if (orders.length === 0) return null;

    return (
        <section className="flex flex-col">
            <ListTitle title={t('perps_limit_orders')} />
            <div className="overflow-hidden rounded-medium bg-backgroundContent">
                {orders.map(item => (
                    <PerpsLimitOrderRow
                        key={`${item.marketId}:${item.order.orderIndex}`}
                        item={item}
                        image={images?.[item.marketId]}
                        onClick={onOpen && (() => onOpen(item.marketId))}
                    />
                ))}
            </div>
        </section>
    );
};
