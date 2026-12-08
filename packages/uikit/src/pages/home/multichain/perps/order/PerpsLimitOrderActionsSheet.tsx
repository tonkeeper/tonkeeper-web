import { FC } from 'react';

import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useTranslation } from '../../../../../hooks/translation';
import { Button } from '../../../../../primitives';
import { Modal } from '../../../../../primitives/Modal';

/**
 * What a resting limit order can do: move its price or be cancelled. An
 * order under the market's smallest size can only be cancelled.
 */
export const PerpsLimitOrderActionsSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    limitPrice: number;
    isBelowMarketMinimum: boolean;
    onEdit: () => void;
    onCancelOrder: () => void;
}> = ({ isOpen, onClose, limitPrice, isBelowMarketMinimum, onEdit, onCancelOrder }) => {
    const { t } = useTranslation();
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            variant="content"
            topBarTitle={t('perps_order_type_limit')}
        >
            <div className="flex flex-col gap-2 pb-4">
                <p className="pb-2 text-center text-body1 text-textSecondary">
                    {`${t('perps_order_price')} ${formatPerpsPrice(limitPrice)}`}
                </p>
                {isBelowMarketMinimum && (
                    <p role="alert" className="pb-2 text-center text-body2 text-accentOrange">
                        {t('perps_limit_order_too_small')}
                    </p>
                )}
                <Button
                    variant="secondary"
                    size="large"
                    fullWidth
                    disabled={isBelowMarketMinimum}
                    onClick={onEdit}
                >
                    {t('perps_position_edit')}
                </Button>
                <Button variant="destructive" size="large" fullWidth onClick={onCancelOrder}>
                    {t('perps_limit_order_cancel')}
                </Button>
            </div>
        </Modal>
    );
};
