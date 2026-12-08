import { useMemo } from 'react';

import { formatPerpsLeverage } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    PerpsPositionSummary,
    PerpsTriggerOrderKind,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { usePerpsTriggerOrders } from '../../../../../state/perps/usePerpsTriggerOrders';
import { PerpsChartMarker } from './PerpsChartPlot';

/**
 * Of several orders of one kind, the one nearest the entry gets the line, as
 * on iOS: the chart has one take profit and one stop loss level.
 */
const nearestTrigger = (
    orders: readonly PerpsTriggerOrderSummary[],
    kind: PerpsTriggerOrderKind,
    entryPrice: number
): number | undefined =>
    orders
        .filter(order => order.kind === kind && order.triggerPrice > 0)
        .reduce<number | undefined>(
            (nearest, order) =>
                nearest === undefined ||
                Math.abs(order.triggerPrice - entryPrice) < Math.abs(nearest - entryPrice)
                    ? order.triggerPrice
                    : nearest,
            undefined
        );

/**
 * A position's chart levels: its entry and liquidation prices, and the take
 * profit and stop loss the venue holds for it. `detailed` adds the side and
 * leverage to the entry's name, where the chart has room for it. The array
 * keeps its identity while the levels do.
 */
export const usePerpsPositionMarkers = (
    position: PerpsPositionSummary | undefined,
    detailed = false
): readonly PerpsChartMarker[] | undefined => {
    const { t } = useTranslation();
    const triggers = usePerpsTriggerOrders(position);
    const side = position?.side;
    const leverage = position?.leverage;
    const entryPrice = position?.entryPrice ?? 0;
    const liquidationPrice = position?.liquidationPrice;
    const takeProfit = nearestTrigger(triggers, 'takeProfit', entryPrice);
    const stopLoss = nearestTrigger(triggers, 'stopLoss', entryPrice);

    return useMemo(() => {
        if (side === undefined) return undefined;
        const sideLabel = [
            t(side === 'long' ? 'perps_long' : 'perps_short'),
            leverage !== undefined && formatPerpsLeverage(leverage)
        ]
            .filter(Boolean)
            .join(' ');
        const markers: PerpsChartMarker[] = [];
        if (entryPrice > 0) {
            markers.push({
                tone: 'entry',
                price: entryPrice,
                label: detailed
                    ? `${t('perps_chart_entry')} · ${sideLabel}`
                    : t('perps_chart_entry')
            });
        }
        if (liquidationPrice && liquidationPrice > 0) {
            markers.push({
                tone: 'liquidation',
                price: liquidationPrice,
                label: t('perps_chart_liquidation')
            });
        }
        if (takeProfit !== undefined) {
            markers.push({
                tone: 'takeProfit',
                price: takeProfit,
                label: t('perps_auto_close_tp')
            });
        }
        if (stopLoss !== undefined) {
            markers.push({ tone: 'stopLoss', price: stopLoss, label: t('perps_auto_close_sl') });
        }
        return markers;
    }, [t, side, leverage, entryPrice, liquidationPrice, takeProfit, stopLoss, detailed]);
};
