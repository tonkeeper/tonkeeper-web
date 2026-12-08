import { intlDateLocale } from '@tonkeeper/core/dist/entries/language';
import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import {
    PerpsLimitOrderChangeKind,
    PerpsLimitOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { Translation } from '../../../../../hooks/translation';

/** `TP $90 000`, `SL $78 000`: the auto close placed with an order, a part per leg; empty without one. */
export const perpsOrderAutoCloseParts = (
    order: PerpsLimitOrderSummary,
    t: Translation
): string[] => {
    const autoClose = autoCloseFromTriggerOrders(order.autoCloseLegs ?? []);
    if (!autoClose) return [];
    return [
        autoClose.takeProfit &&
            `${t('perps_auto_close_tp')} ${formatPerpsPrice(autoClose.takeProfit.triggerPrice)}`,
        autoClose.stopLoss &&
            `${t('perps_auto_close_sl')} ${formatPerpsPrice(autoClose.stopLoss.triggerPrice)}`
    ].filter((part): part is string => Boolean(part));
};

/** `Limit price`, or `Limit price · Expires 3 Feb` for an order with an expiry. */
export const perpsOrderPriceCaption = (
    order: PerpsLimitOrderSummary,
    t: Translation,
    language: string
): string => {
    if (!(order.expiresAtSeconds > 0)) return t('perps_limit_order_price');
    const date = new Intl.DateTimeFormat(intlDateLocale(language), {
        day: 'numeric',
        month: 'short'
    }).format(new Date(order.expiresAtSeconds * 1000));
    return t('perps_limit_order_price_expires', { date });
};

export const perpsOrderChangeToast = (kind: PerpsLimitOrderChangeKind, t: Translation) =>
    kind === 'cancel'
        ? {
              pending: t('perps_toast_order_cancelling'),
              done: t('perps_toast_order_cancelled'),
              failed: t('perps_toast_order_cancel_failed')
          }
        : {
              pending: t('perps_toast_order_updating'),
              done: t('perps_toast_order_updated'),
              failed: t('perps_toast_order_update_failed')
          };
