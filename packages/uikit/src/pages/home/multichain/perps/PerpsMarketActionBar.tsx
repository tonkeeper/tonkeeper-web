import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import {
    PinnedActionBar,
    pinnedActionButtonClass,
    pinnedTertiaryActionButtonClass
} from '../PinnedActionBar';

/**
 * The actions pinned to the bottom of a market page: Long / Short, Edit /
 * Cash Out once the account holds a position on the market, or Edit /
 * Cancel order while only a limit order rests there.
 */
export const PerpsMarketActionBar: FC<{
    compact: boolean;
    onLong?: () => void;
    onShort?: () => void;
    /** Set while a position is open: its actions take the bar. */
    position?: { onEdit?: () => void; onCashOut?: () => void };
    /** Set while a limit order rests on a market without a position. */
    limitOrder?: { onEdit?: () => void; onCancel?: () => void; editDisabled?: boolean };
}> = ({ compact, onLong, onShort, position, limitOrder }) => {
    const { t } = useTranslation();

    if (position) {
        return (
            <PinnedActionBar compact={compact} className="px-4">
                <button
                    type="button"
                    onClick={position.onEdit}
                    className={pinnedTertiaryActionButtonClass}
                >
                    {t('perps_position_edit')}
                </button>
                <button
                    type="button"
                    onClick={position.onCashOut}
                    className={pinnedActionButtonClass}
                >
                    {t('perps_position_cash_out')}
                </button>
            </PinnedActionBar>
        );
    }

    if (limitOrder) {
        return (
            <PinnedActionBar compact={compact} className="px-4">
                <button
                    type="button"
                    onClick={limitOrder.onEdit}
                    disabled={limitOrder.editDisabled}
                    className={cn(
                        pinnedTertiaryActionButtonClass,
                        'disabled:cursor-default disabled:opacity-[0.48]'
                    )}
                >
                    {t('perps_position_edit')}
                </button>
                <button
                    type="button"
                    onClick={limitOrder.onCancel}
                    className={pinnedActionButtonClass}
                >
                    {t('perps_limit_order_cancel')}
                </button>
            </PinnedActionBar>
        );
    }

    return (
        <PinnedActionBar compact={compact} className="px-4">
            <button type="button" onClick={onLong} className={pinnedActionButtonClass}>
                {t('perps_long')}
            </button>
            <button type="button" onClick={onShort} className={pinnedActionButtonClass}>
                {t('perps_short')}
            </button>
        </PinnedActionBar>
    );
};
