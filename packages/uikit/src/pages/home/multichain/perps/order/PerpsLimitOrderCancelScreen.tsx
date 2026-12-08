import { FC } from 'react';

import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { Modal } from '../../../../../primitives/Modal';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';
import { perpsOrderChangeToast } from './perpsLimitOrderText';
import { PerpsLimitOrderConfirmView } from './PerpsLimitOrderConfirmView';

/**
 * The confirmation that cancels one resting limit order. Confirm plans the
 * cancel of that order on a fresh read, signs and sends it; an order already
 * gone closes the sheet.
 */
export const PerpsLimitOrderCancelScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack?: () => void;
    item: PerpsPortfolioOrder;
    details: PerpsMarketDetails;
}> = ({ isOpen, onClose, onBack, item, details }) => {
    const { t } = useTranslation();
    const { service } = usePerpsTrading();
    const { market } = details;
    const { order } = item;

    const submit = usePerpsTradeSubmit({
        send: async () =>
            service!.submitLimitOrderChange(
                await service!.prepareLimitOrderChange({
                    kind: 'cancel',
                    marketId: market.marketIndex,
                    orderIndex: order.orderIndex,
                    orderId: order.id
                })
            ),
        toast: () => perpsOrderChangeToast('cancel', t),
        failed: t('perps_toast_order_cancel_failed'),
        onDone: onClose
    });

    return (
        <Modal isOpen={isOpen} onClose={onClose} onBack={onBack} variant="content">
            <PerpsLimitOrderConfirmView
                kind="cancel"
                item={item}
                symbol={market.symbol}
                sizeDecimals={market.sizeDecimals}
                image={details.image}
                error={submit.error}
                submitting={submit.isSubmitting}
                onConfirm={submit.submit}
            />
        </Modal>
    );
};
