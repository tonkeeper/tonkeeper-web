import { FC, useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { perpsAutoCloseLegsPassed } from '@tonkeeper/core/dist/service/perps/perpsAutoClose';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import { submitPerpsLimitOrderEdit } from '@tonkeeper/core/dist/service/perps/trading/perpsLimitOrderEdit';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';
import { PerpsPreparedLimitOrderChange } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';

import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { Modal } from '../../../../../primitives/Modal';
import { usePerpsOpenOrders } from '../../../../../state/perps/usePerpsPositions';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { perpsTradingErrorText } from '../open/perpsTradingErrorText';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';
import { perpsOrderChangeToast } from './perpsLimitOrderText';
import { PerpsLimitOrderConfirmView } from './PerpsLimitOrderConfirmView';

/**
 * The review of a new price for a limit order: the change is planned under
 * the trading key as soon as the screen opens, so the size and price shown
 * are the ones Confirm signs. Confirm cancels the TP/SL legs the new price
 * passes, then moves the price. When the order changed under the review (a
 * partial fill, other legs), the live order is read again and the change is
 * planned again, so the screen shows the size Confirm signs.
 */
export const PerpsLimitOrderEditScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack?: () => void;
    item: PerpsPortfolioOrder;
    details: PerpsMarketDetails;
    limitPrice: BigNumber;
}> = ({ isOpen, onClose, onBack, item, details, limitPrice }) => {
    const { t } = useTranslation();
    const { service, ensureTradingKey } = usePerpsTrading();
    const { market } = details;
    const queryClient = useQueryClient();
    const orders = usePerpsOpenOrders();
    const { order } =
        orders.data?.find(
            candidate =>
                candidate.marketId === item.marketId &&
                candidate.order.orderIndex === item.order.orderIndex
        ) ?? item;
    const orderRef = useRef(order);
    orderRef.current = order;
    const refreshOrder = () => queryClient.refetchQueries([QueryKey.perpsPositions]);
    const symbol = market.symbol;

    const prepare = useMutation<PerpsPreparedLimitOrderChange | undefined, PerpsTradingError>(
        async () => {
            try {
                await ensureTradingKey();
            } catch {
                onClose();
                return undefined;
            }
            try {
                return await service!.prepareLimitOrderChange({
                    kind: 'modify',
                    marketId: market.marketIndex,
                    orderIndex: order.orderIndex,
                    limitPrice: limitPrice.toNumber(),
                    baseAmount: orderRef.current.remainingBaseAmount,
                    orderId: orderRef.current.id
                });
            } catch (e) {
                const error = await toPerpsTradingError(e);
                // The order already rests at this price.
                if (error.kind === 'nothingToChange') onClose();
                if (error.kind === 'stalePreparedTransaction') void refreshOrder();
                throw error;
            }
        }
    );
    const prepareOnce = prepare.mutate;
    useEffect(() => {
        if (service) prepareOnce();
    }, [service, prepareOnce, order.remainingBaseAmount]);

    const prepared = prepare.data;
    const signedPrice = prepared?.review.limitPrice ?? limitPrice.toNumber();
    const autoClose = autoCloseFromTriggerOrders(order.autoCloseLegs ?? []);
    const passed = perpsAutoCloseLegsPassed({
        side: order.side,
        limitPrice: signedPrice,
        takeProfitPrice: autoClose?.takeProfit?.triggerPrice,
        stopLossPrice: autoClose?.stopLoss?.triggerPrice
    });
    const removedLegs = (order.autoCloseLegs ?? []).filter(leg => passed[leg.kind]);

    const submit = usePerpsTradeSubmit({
        send: () => submitPerpsLimitOrderEdit(service!, prepared!, removedLegs),
        toast: () => perpsOrderChangeToast('modify', t),
        failed: t('perps_toast_order_update_failed'),
        onFailed: kind => {
            if (kind !== 'stalePreparedTransaction') return;
            refreshOrder().then(() => prepareOnce());
        },
        onDone: onClose
    });

    const prepareError = prepare.error
        ? perpsTradingErrorText(prepare.error.kind, t, t('perps_toast_order_update_failed'))
        : undefined;

    return (
        <Modal isOpen={isOpen} onClose={onClose} onBack={onBack} variant="content">
            <PerpsLimitOrderConfirmView
                kind="modify"
                item={item}
                symbol={symbol}
                sizeDecimals={market.sizeDecimals}
                image={details.image}
                review={prepare.isLoading ? undefined : prepared?.review}
                removedLegs={removedLegs}
                error={submit.error ?? prepareError}
                submitting={submit.isSubmitting}
                onConfirm={submit.submit}
            />
        </Modal>
    );
};
