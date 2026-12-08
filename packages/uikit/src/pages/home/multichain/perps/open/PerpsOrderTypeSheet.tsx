import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import IcDonemarkOutline28 from '../../../../../icons/components/IcDonemarkOutline28';
import IcMoney28 from '../../../../../icons/components/IcMoney28';
import IcSaleBadge28 from '../../../../../icons/components/IcSaleBadge28';
import { cn } from '../../../../../libs/css';
import { Modal } from '../../../../../primitives/Modal';
import { PerpsSheetRow } from '../PerpsSheetRow';
import { PerpsOrderType } from './PerpsOrderTitle';

const Check: FC<{ shown: boolean }> = ({ shown }) => (
    <IcDonemarkOutline28 className={cn('size-7 text-accentBlue', !shown && 'invisible')} />
);

/** Picks how a position opens: at the market's price now, or at a price the user sets. */
export const PerpsOrderTypeSheet: FC<{
    isOpen: boolean;
    onClose: () => void;
    orderType: PerpsOrderType;
    onSelect: (orderType: PerpsOrderType) => void;
}> = ({ isOpen, onClose, orderType, onSelect }) => {
    const { t } = useTranslation();
    const title = t('perps_order_type_title');
    return (
        <Modal isOpen={isOpen} onClose={onClose} topBarTitle={title} variant="content">
            <div
                role="radiogroup"
                aria-label={title}
                className="mb-4 overflow-hidden rounded-medium"
            >
                <PerpsSheetRow
                    role="radio"
                    icon={<IcMoney28 className="size-7" />}
                    title={t('perps_order_type_market')}
                    description={t('perps_order_type_market_description')}
                    checked={orderType === 'market'}
                    accessory={<Check shown={orderType === 'market'} />}
                    onClick={() => onSelect('market')}
                />
                <PerpsSheetRow
                    role="radio"
                    icon={<IcSaleBadge28 className="size-7" />}
                    title={t('perps_order_type_limit')}
                    description={t('perps_order_type_limit_description')}
                    checked={orderType === 'limit'}
                    accessory={<Check shown={orderType === 'limit'} />}
                    onClick={() => onSelect('limit')}
                    last
                />
            </div>
        </Modal>
    );
};
