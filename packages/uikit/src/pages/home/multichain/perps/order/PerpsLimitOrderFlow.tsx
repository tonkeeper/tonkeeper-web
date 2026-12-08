import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { isPerpsOrderBelowMarketMinimum } from '@tonkeeper/core/dist/service/perps/perpsPositions';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { PerpsLimitPriceSheet } from '../open/PerpsLimitPriceSheet';
import { PerpsLimitOrderActionsSheet } from './PerpsLimitOrderActionsSheet';
import { PerpsLimitOrderCancelScreen } from './PerpsLimitOrderCancelScreen';
import { PerpsLimitOrderEditScreen } from './PerpsLimitOrderEditScreen';

export type PerpsLimitOrderAction = 'actions' | 'edit' | 'cancel';

type Step =
    | { kind: 'actions' }
    /** `limitPrice` is the one typed before Back from the review. */
    | { kind: 'edit'; limitPrice?: BigNumber }
    | { kind: 'review'; limitPrice: BigNumber }
    | { kind: 'cancel' };

/**
 * Changing one resting limit order: its actions, a new price through Set
 * Limit Price and its review, or the cancel confirmation. Every step acts on
 * the order picked, by its venue index.
 */
export const PerpsLimitOrderFlow: FC<{
    onClose: () => void;
    item: PerpsPortfolioOrder;
    details: PerpsMarketDetails;
    /** The mark price, live or from the market snapshot; unset until one is known. */
    price: BigNumber | undefined;
    action: PerpsLimitOrderAction;
}> = ({ onClose, item, details, price, action }) => {
    const [step, setStep] = useState<Step>({ kind: action });
    const { order } = item;
    const { market } = details;
    if (step.kind === 'actions') {
        return (
            <PerpsLimitOrderActionsSheet
                isOpen
                onClose={onClose}
                limitPrice={order.limitPrice}
                isBelowMarketMinimum={isPerpsOrderBelowMarketMinimum(order, market)}
                onEdit={() => setStep({ kind: 'edit' })}
                onCancelOrder={() => setStep({ kind: 'cancel' })}
            />
        );
    }

    if (step.kind === 'edit') {
        const autoClose = autoCloseFromTriggerOrders(order.autoCloseLegs ?? []);
        const takeProfit = autoClose?.takeProfit?.triggerPrice;
        const stopLoss = autoClose?.stopLoss?.triggerPrice;
        return (
            <PerpsLimitPriceSheet
                isOpen
                onClose={onClose}
                side={order.side}
                referencePrice={price ?? new BigNumber(order.limitPrice)}
                priceDecimals={market.priceDecimals}
                limitPrice={step.limitPrice ?? new BigNumber(order.limitPrice)}
                autoClose={{
                    takeProfitPrice:
                        takeProfit !== undefined ? new BigNumber(takeProfit) : undefined,
                    stopLossPrice: stopLoss !== undefined ? new BigNumber(stopLoss) : undefined
                }}
                passedAutoClose="isRemoved"
                onApply={limitPrice => setStep({ kind: 'review', limitPrice })}
            />
        );
    }

    if (step.kind === 'review') {
        return (
            <PerpsLimitOrderEditScreen
                isOpen
                onClose={onClose}
                onBack={() => setStep({ kind: 'edit', limitPrice: step.limitPrice })}
                item={item}
                details={details}
                limitPrice={step.limitPrice}
            />
        );
    }

    return (
        <PerpsLimitOrderCancelScreen
            isOpen
            onClose={onClose}
            onBack={action === 'actions' ? () => setStep({ kind: 'actions' }) : undefined}
            item={item}
            details={details}
        />
    );
};
