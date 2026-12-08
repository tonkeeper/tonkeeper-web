import type {
    PerpsAutoCloseLeg as SdkPerpsAutoCloseLeg,
    PerpsAutoCloseSpec as SdkPerpsAutoCloseSpec,
    PerpsOrderSpec as SdkPerpsOrderSpec,
    PerpsTradeIntent as SdkPerpsTradeIntent
} from '@tonkeeper/chainkit';

import { chainkit } from '../../../chains/chainkitLoader';
import type {
    PerpsAutoCloseLeg,
    PerpsAutoCloseSpec,
    PerpsOrderSpec,
    PerpsTradeIntent
} from './perpsPlannerModels';

export const toSdkOrderSpec = (order: PerpsOrderSpec): SdkPerpsOrderSpec => {
    const { Companion } = chainkit().PerpsOrderSpec;
    return order.kind === 'Market'
        ? Companion.market(
              order.maxSlippagePpm ?? null,
              order.slippageUtilizationPpm,
              order.marginSafetyBufferPpm
          )
        : Companion.limit(order.limitPrice, order.postOnly, order.orderExpiryUnixMs);
};

const toSdkAutoCloseLeg = (leg: PerpsAutoCloseLeg): SdkPerpsAutoCloseLeg =>
    new (chainkit().PerpsAutoCloseLeg)(
        leg.triggerPrice,
        leg.maxSlippagePpm ?? null,
        leg.expiryUnixMs,
        leg.clientOrderIndex
    );

export const toSdkAutoCloseSpec = (
    spec: PerpsAutoCloseSpec | undefined
): SdkPerpsAutoCloseSpec | null =>
    spec
        ? new (chainkit().PerpsAutoCloseSpec)(
              spec.takeProfit ? toSdkAutoCloseLeg(spec.takeProfit) : null,
              spec.stopLoss ? toSdkAutoCloseLeg(spec.stopLoss) : null,
              spec.replacedTakeProfitOrderIndex ?? null,
              spec.replacedStopLossOrderIndex ?? null
          )
        : null;

export const toSdkTradeIntent = (intent: PerpsTradeIntent): SdkPerpsTradeIntent => {
    const { Companion } = chainkit().PerpsTradeIntent;
    const { operationId, scope, marketId } = intent;
    switch (intent.kind) {
        case 'Open':
            return Companion.open(
                operationId,
                scope,
                marketId,
                intent.side,
                intent.marginBudgetQuote,
                intent.initialMarginBps,
                intent.clientOrderIndex,
                toSdkOrderSpec(intent.order),
                toSdkAutoCloseSpec(intent.autoClose)
            );
        case 'Add':
            return Companion.add(
                operationId,
                scope,
                marketId,
                intent.positionId,
                intent.side,
                intent.marginBudgetQuote,
                intent.initialMarginBps,
                intent.clientOrderIndex,
                toSdkOrderSpec(intent.order),
                toSdkAutoCloseSpec(intent.autoClose)
            );
        case 'Close':
            return Companion.close(
                operationId,
                scope,
                marketId,
                intent.positionId,
                intent.side,
                intent.positionBaseAmount,
                intent.baseAmount ?? null,
                intent.maxSlippagePpm ?? null,
                intent.clientOrderIndex,
                toSdkAutoCloseSpec(intent.autoClose)
            );
        case 'AutoClose':
            return Companion.autoClose(
                operationId,
                scope,
                marketId,
                intent.positionId,
                intent.side,
                toSdkAutoCloseSpec(intent.autoClose)
            );
        case 'Margin':
            return Companion.margin(
                operationId,
                scope,
                marketId,
                intent.positionId,
                intent.amountQuote,
                intent.addToPosition
            );
        case 'OrderCancel':
            return Companion.orderCancel(operationId, scope, marketId, intent.orderIndex);
        case 'OrderModify':
            return Companion.orderModify(
                operationId,
                scope,
                marketId,
                intent.orderIndex,
                intent.baseAmount,
                intent.price,
                intent.triggerPrice ?? null
            );
    }
};
