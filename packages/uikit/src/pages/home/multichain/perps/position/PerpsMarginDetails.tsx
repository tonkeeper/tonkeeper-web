import { FC, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    PerpsMarginChangeDirection,
    PerpsPositionSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useDebouncedValue } from '../../../../../hooks/useDebouncedValue';
import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { MultichainDetailCell } from '../../MultichainDetailCell';
import { PerpsConfirmChange } from '../PerpsConfirmView';

const AMOUNT_SETTLE_MS = 300;

/**
 * The Adjust Margin form's liquidation row, priced by the planner as the
 * amount is typed, as iOS does. It reports whether removing that much would
 * leave the position within reach of liquidation at once, so the form can
 * hold Review back before the confirmation refuses it.
 */
export const PerpsMarginDetails: FC<{
    marketId: number;
    direction: PerpsMarginChangeDirection;
    position: PerpsPositionSummary;
    amount: BigNumber;
    /** The smallest amount the venue takes; nothing smaller is priced. */
    minimum: BigNumber;
    onImmediateRisk: (atRisk: boolean) => void;
}> = ({ marketId, direction, position, amount, minimum, onImmediateRisk }) => {
    const { t } = useTranslation();
    const { service, walletId } = usePerpsTrading();
    const settled = useDebouncedValue(amount.toFixed(), AMOUNT_SETTLE_MS);
    const priced = new BigNumber(settled).gte(minimum) && settled === amount.toFixed();

    const preview = useQuery(
        [QueryKey.perpsClosePreview, walletId, 'margin-form', marketId, direction, settled],
        () => service!.previewMarginChange({ marketId, direction, amountUsd: settled }),
        {
            enabled: service !== undefined && priced,
            retry: false,
            refetchOnWindowFocus: false
        }
    );

    const atRisk = priced && direction === 'reduce' && preview.data?.isImmediateRisk === true;
    useEffect(() => {
        onImmediateRisk(atRisk);
        // `onImmediateRisk` is the flow's own setter.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [atRisk]);

    const from = position.liquidationPrice > 0 ? formatPerpsPrice(position.liquidationPrice) : '';
    const next = preview.data?.liquidationPrice?.new;
    const value = !from ? (
        t('perps_confirm_unavailable')
    ) : priced && !preview.isError ? (
        <PerpsConfirmChange
            from={from}
            to={next !== undefined && !preview.isFetching ? formatPerpsPrice(next) : undefined}
        />
    ) : (
        from
    );

    return (
        <div className="rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
            <MultichainDetailCell label={t('perps_confirm_liquidation')} value={value} last />
        </div>
    );
};
