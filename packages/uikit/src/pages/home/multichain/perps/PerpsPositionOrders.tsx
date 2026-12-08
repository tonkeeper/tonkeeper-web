import { FC } from 'react';

import {
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    PerpsPositionSummary,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { ListTitle } from '../ListTitle';
import { diffColorClass } from '../multichain-utils';
import { PerpsActionRow } from './PerpsActionRow';
import { PerpsTag } from './PerpsTag';

const signedUsd = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPerpsUsd(Math.abs(value))}`;

/**
 * A trigger sits on the market's price tick, so its exact return lands a hair under the percent
 * the user set (49.9989 for 50): rounded, not cut, it reads as that percent.
 */
const roundToHundredths = (percent: number): number =>
    (Math.sign(percent) * Math.round(Number((Math.abs(percent) * 100).toFixed(8)))) / 100;

/** What the position makes or loses when the trigger fills, in dollars and as a return on margin. */
export const perpsTriggerOutcome = (
    position: PerpsPositionSummary,
    order: Pick<PerpsTriggerOrderSummary, 'triggerPrice' | 'projectedROIPercent'>
): { pnlUsd: number; roiPercent: number } => {
    const sign = position.side === 'long' ? 1 : -1;
    const move = (order.triggerPrice - position.entryPrice) * sign;
    const leverage =
        position.leverage ??
        (position.marginUsd > 0 ? position.notionalUsd / position.marginUsd : 1);
    const roi =
        order.projectedROIPercent ??
        (position.entryPrice > 0 ? (move * leverage * 100) / position.entryPrice : 0);
    return { pnlUsd: move * position.baseSize, roiPercent: roundToHundredths(roi) };
};

const OrderRow: FC<{
    position: PerpsPositionSummary;
    order: PerpsTriggerOrderSummary;
    onClick?: () => void;
}> = ({ position, order, onClick }) => {
    const { t } = useTranslation();
    const { pnlUsd, roiPercent } = perpsTriggerOutcome(position, order);
    const takeProfit = order.kind === 'takeProfit';

    return (
        <button
            type="button"
            onClick={onClick}
            className="flex w-full cursor-pointer items-center gap-3 border-b border-separatorCommon p-4 text-left transition-colors duration-100 hover:bg-backgroundContentTint"
        >
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5 text-label1 text-textPrimary">
                    <span className="truncate">
                        {t(
                            position.side === 'long'
                                ? 'perps_position_close_long'
                                : 'perps_position_close_short'
                        )}
                    </span>
                    <PerpsTag tone={takeProfit ? 'up' : 'down'}>
                        {t(takeProfit ? 'perps_auto_close_tp' : 'perps_auto_close_sl')}
                    </PerpsTag>
                </span>
                <span className="truncate text-body2 text-textSecondary">
                    {t('perps_position_order_price', {
                        price: formatPerpsPrice(order.triggerPrice)
                    })}
                </span>
            </span>
            <span
                className={cn(
                    'flex shrink-0 flex-col items-end text-right',
                    diffColorClass(String(pnlUsd))
                )}
            >
                <span className="text-label1">{signedUsd(pnlUsd)}</span>
                <span className="text-body2 opacity-[0.48]">
                    {formatPerpsPriceChange(roiPercent)}
                </span>
            </span>
        </button>
    );
};

/**
 * The take profit and stop loss resting on a position, each one tap from
 * Auto Close, and the row that sets the missing one. Nothing while neither
 * is set: the card's own Set Auto Close row stands for them then.
 */
export const PerpsPositionOrders: FC<{
    position: PerpsPositionSummary;
    triggers: readonly PerpsTriggerOrderSummary[];
    onEdit?: () => void;
}> = ({ position, triggers, onEdit }) => {
    const { t } = useTranslation();
    const takeProfit = triggers.find(order => order.kind === 'takeProfit');
    const stopLoss = triggers.find(order => order.kind === 'stopLoss');
    if (!takeProfit && !stopLoss) return null;

    const orders = [takeProfit, stopLoss].filter(
        (order): order is PerpsTriggerOrderSummary => order !== undefined
    );
    const missing = !takeProfit
        ? 'perps_position_set_take_profit'
        : !stopLoss
        ? 'perps_position_set_stop_loss'
        : undefined;

    return (
        <section className="flex flex-col px-4 pb-4">
            <ListTitle title={t('perps_position_orders')} />
            <div className="overflow-hidden rounded-medium bg-backgroundContent [&>*:last-child]:border-b-0">
                {orders.map(order => (
                    <OrderRow key={order.kind} position={position} order={order} onClick={onEdit} />
                ))}
                {missing && <PerpsActionRow label={t(missing)} onClick={onEdit} last />}
            </div>
        </section>
    );
};
