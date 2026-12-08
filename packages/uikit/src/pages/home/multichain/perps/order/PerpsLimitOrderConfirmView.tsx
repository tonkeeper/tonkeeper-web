import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsToken
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import {
    PerpsLimitOrderChangeKind,
    PerpsPortfolioOrder,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { PerpsConfirmChange, PerpsConfirmRow, PerpsConfirmView } from '../PerpsConfirmView';
import { PerpsConfirmAction } from '../PerpsConfirmAction';

/**
 * The review of a change to one limit order. A cancel shows the order as it
 * rests; a modify shows the old and new price, the size it signs and the
 * TP/SL legs the new price passes, which Confirm cancels first.
 */
export const PerpsLimitOrderConfirmView: FC<{
    kind: PerpsLimitOrderChangeKind;
    item: PerpsPortfolioOrder;
    /** The market's base asset, such as `BTC`. */
    symbol: string;
    sizeDecimals: number;
    image?: string;
    /** The planned change; unset while it is being read from the venue. */
    review?: { limitPrice?: number; baseAmount: number };
    removedLegs?: readonly PerpsTriggerOrderSummary[];
    error?: string;
    submitting?: boolean;
    onConfirm: () => void;
}> = ({
    kind,
    item,
    symbol,
    sizeDecimals,
    image,
    review,
    removedLegs = [],
    error,
    submitting,
    onConfirm
}) => {
    const { t } = useTranslation();
    const { order } = item;
    const isLong = order.side === 'long';
    const size = (base: number) => formatPerpsToken(base, symbol, sizeDecimals);

    const rows: PerpsConfirmRow[] = [];
    if (kind === 'modify') {
        rows.push(
            {
                label: t('perps_order_price'),
                value: (
                    <PerpsConfirmChange
                        from={formatPerpsPrice(order.limitPrice)}
                        to={
                            review?.limitPrice !== undefined
                                ? formatPerpsPrice(review.limitPrice)
                                : undefined
                        }
                    />
                )
            },
            { label: t('perps_confirm_size'), value: review && size(review.baseAmount) }
        );
        removedLegs.forEach(leg =>
            rows.push({
                label: t(
                    leg.kind === 'takeProfit'
                        ? 'perps_limit_price_take_profit_removed'
                        : 'perps_limit_price_stop_loss_removed'
                ),
                value: (
                    // The label is long; a price broken across lines reads as another number.
                    <span className="whitespace-nowrap">{formatPerpsPrice(leg.triggerPrice)}</span>
                )
            })
        );
    } else {
        const autoClose = autoCloseFromTriggerOrders(order.autoCloseLegs ?? []);
        rows.push(
            { label: t('perps_limit_order_price'), value: formatPerpsPrice(order.limitPrice) },
            { label: t('perps_confirm_size'), value: size(order.remainingBaseAmount) }
        );
        if (item.leverage !== undefined) {
            rows.push({
                label: t('perps_open_leverage'),
                value: formatPerpsLeverage(item.leverage)
            });
        }
        if (autoClose?.takeProfit) {
            rows.push({
                label: t('perps_limit_order_take_profit'),
                value: formatPerpsPrice(autoClose.takeProfit.triggerPrice)
            });
        }
        if (autoClose?.stopLoss) {
            rows.push({
                label: t('perps_limit_order_stop_loss'),
                value: formatPerpsPrice(autoClose.stopLoss.triggerPrice)
            });
        }
    }

    const title =
        kind === 'cancel'
            ? t(isLong ? 'perps_confirm_cancel_order_long' : 'perps_confirm_cancel_order_short', {
                  symbol
              })
            : t(isLong ? 'perps_confirm_edit_order_long' : 'perps_confirm_edit_order_short', {
                  symbol
              });

    return (
        <PerpsConfirmView
            image={image}
            title={title}
            rows={rows}
            error={error}
            action={
                <PerpsConfirmAction
                    disabled={kind === 'modify' && !review}
                    loading={submitting}
                    onConfirm={onConfirm}
                />
            }
        />
    );
};
