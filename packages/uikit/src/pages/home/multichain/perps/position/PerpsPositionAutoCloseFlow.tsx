import { FC, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { multichainApiWalletCredentials } from '@tonkeeper/core/dist/service/chainkit/walletAuthService';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { perpsEffectiveLeverage } from '@tonkeeper/core/dist/service/perps/perpsMath';
import { autoCloseFromTriggerOrders } from '@tonkeeper/core/dist/service/perps/trading/perpsAutoCloseChange';
import { PerpsReviewDrift } from '@tonkeeper/core/dist/service/perps/trading/perpsReviewDrift';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import {
    PerpsAutoClose,
    perpsCancelledTrigger,
    PerpsPositionSummary,
    perpsTriggerCancelKey,
    PerpsTriggerOrderSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { useActiveAccount } from '../../../../../state/wallet';
import { PerpsAutoCloseSheet, PerpsAutoCloseValue } from '../open/PerpsAutoCloseSheet';
import { perpsTradingFailureText } from '../open/perpsTradingErrorText';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';

const toTarget = (value: PerpsAutoCloseValue): PerpsAutoClose => ({
    takeProfit: value.takeProfitPrice && { triggerPrice: value.takeProfitPrice.toNumber() },
    stopLoss: value.stopLossPrice && { triggerPrice: value.stopLossPrice.toNumber() }
});

const positive = (value: number) => (value > 0 ? new BigNumber(value) : undefined);

/**
 * Set Auto Close on an open position: the sheet starts from the take profit
 * and stop loss the venue holds, read afresh on each opening, and Set replaces
 * them, or clears both when both are empty. When they cannot be read, Set
 * stays off, so it never clears a leg the user did not see. Set cancels only
 * the orders the sheet showed: when the venue names others, nothing is signed
 * and the sheet starts again from the orders it holds now. There is no
 * separate confirmation, as on iOS.
 */
export const PerpsPositionAutoCloseFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
    /** The mark price, live or from the market snapshot; unset until one is known. */
    price: BigNumber | undefined;
}> = ({ isOpen, onClose, position, details, price }) => {
    const { t } = useTranslation();
    const { service, serviceError } = usePerpsTrading();
    const walletId = multichainApiWalletCredentials(useActiveAccount())?.walletId;
    const marketId = details.market.marketIndex;
    const target = useRef<PerpsAutoClose>({});

    const resting = useQuery<PerpsTriggerOrderSummary[] | null, PerpsTradingError>(
        [QueryKey.perpsPositions, walletId, 'triggers', marketId, position.side, 'held'],
        async () => {
            try {
                return (await service!.restingTriggerOrders(marketId, position.side)) ?? null;
            } catch (e) {
                throw await toPerpsTradingError(e);
            }
        },
        { enabled: service !== undefined, retry: false, refetchOnWindowFocus: false }
    );

    const submit = usePerpsTradeSubmit({
        send: async () => {
            const prepared = await service!.prepareAutoCloseChange({
                marketId,
                target: target.current
            });
            const shown = (resting.data ?? []).map(perpsCancelledTrigger);
            if (!PerpsReviewDrift.sameCancelled(shown, prepared.review.cancelled)) {
                resting.refetch();
                throw new PerpsTradingError('stalePreparedTransaction');
            }
            return service!.submitAutoCloseChange(prepared);
        },
        failed: t('perps_toast_adjust_failed'),
        onDone: onClose
    });

    if (!resting.isFetchedAfterMount && !serviceError) return null;
    const known = resting.isSuccess && resting.data !== null;
    const readError = known
        ? undefined
        : (resting.error && perpsTradingFailureText(resting.error, t)) ?? t('perps_error_generic');
    const held = known ? autoCloseFromTriggerOrders(resting.data ?? []) : undefined;
    const heldKeys = (resting.data ?? []).map(
        order => `${order.kind}:${perpsTriggerCancelKey(order)}`
    );
    const leverage = perpsEffectiveLeverage({
        leverage: position.leverage,
        marginUsd: position.marginUsd,
        notionalUsd: position.notionalUsd
    })?.toNumber();

    return (
        <PerpsAutoCloseSheet
            key={heldKeys.join()}
            isOpen={isOpen}
            onClose={onClose}
            side={position.side}
            referencePrice={price}
            entryPrice={positive(position.entryPrice)}
            baseSize={positive(Math.abs(position.baseSize))}
            leverage={leverage}
            priceDecimals={details.market.priceDecimals}
            liquidationPrice={positive(position.liquidationPrice)}
            margin={new BigNumber(position.marginUsd)}
            value={{
                takeProfitPrice: held?.takeProfit && new BigNumber(held.takeProfit.triggerPrice),
                stopLossPrice: held?.stopLoss && new BigNumber(held.stopLoss.triggerPrice)
            }}
            applying={submit.isSubmitting}
            error={submit.error ?? readError}
            locked={readError !== undefined}
            onApply={value => {
                target.current = toTarget(value);
                submit.submit();
            }}
        />
    );
};
