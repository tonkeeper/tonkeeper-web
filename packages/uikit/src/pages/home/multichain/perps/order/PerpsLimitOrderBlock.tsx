import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { ListTitle } from '../../ListTitle';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { PerpsTag } from '../PerpsTag';
import { perpsOrderPriceCaption } from './perpsLimitOrderText';

const OrderCard: FC<{
    item: PerpsPortfolioOrder;
    onClick?: () => void;
}> = ({ item, onClick }) => {
    const { t, i18n } = useTranslation();
    const { order } = item;
    const autoClose = autoCloseFromTriggerOrders(order.autoCloseLegs ?? []);
    const takeProfit = autoClose?.takeProfit;
    const stopLoss = autoClose?.stopLoss;

    return (
        <div className="flex flex-col gap-2">
            <button
                type="button"
                onClick={onClick}
                className="flex w-full cursor-pointer items-start gap-2 rounded-medium bg-backgroundContent p-4 text-left transition-colors duration-100 hover:bg-backgroundContentTint"
            >
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-h2 text-textPrimary">
                        {formatPerpsPrice(order.limitPrice)}
                    </span>
                    <span className="truncate text-body2 text-textSecondary">
                        {perpsOrderPriceCaption(order, t, i18n.language)}
                    </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 py-0.5">
                    {item.leverage !== undefined && (
                        <PerpsTag>{formatPerpsLeverage(item.leverage)}</PerpsTag>
                    )}
                    <PerpsTag tone={order.side === 'long' ? 'up' : 'down'}>
                        {t(order.side === 'long' ? 'perps_long' : 'perps_short')}
                    </PerpsTag>
                </span>
            </button>
            {(takeProfit || stopLoss) && (
                <div className="rounded-medium bg-backgroundContent">
                    {takeProfit && (
                        <MultichainDetailCell
                            label={t('perps_limit_order_take_profit')}
                            value={formatPerpsPrice(takeProfit.triggerPrice)}
                            last={!stopLoss}
                        />
                    )}
                    {stopLoss && (
                        <MultichainDetailCell
                            label={t('perps_limit_order_stop_loss')}
                            value={formatPerpsPrice(stopLoss.triggerPrice)}
                            last
                        />
                    )}
                </div>
            )}
        </div>
    );
};

/**
 * `Limit orders` on a market page: each resting order's price with its side,
 * then the take profit and stop loss placed with it. A tap opens the order's
 * actions. Renders nothing without an order.
 */
export const PerpsLimitOrderBlock: FC<{
    orders: readonly PerpsPortfolioOrder[];
    onSelect?: (item: PerpsPortfolioOrder) => void;
}> = ({ orders, onSelect }) => {
    const { t } = useTranslation();
    if (orders.length === 0) return null;

    return (
        <section className="flex flex-col px-4 pb-4">
            <ListTitle title={t('perps_limit_orders')} />
            <div className="flex flex-col gap-2">
                {orders.map(item => (
                    <OrderCard
                        key={item.order.orderIndex.toString()}
                        item={item}
                        onClick={onSelect && (() => onSelect(item))}
                    />
                ))}
            </div>
        </section>
    );
};
