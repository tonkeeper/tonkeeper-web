import { FC } from 'react';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { formatPerpsPrice, formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsMarginChangeIntent } from '@tonkeeper/core/dist/service/perps/trading/perpsChainIntents';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import {
    PerpsMarginChangeDirection,
    PerpsMarginChangeReview,
    PerpsPositionSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { Modal } from '../../../../../primitives/Modal';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { perpsTradingErrorText, perpsTradingFailureText } from '../open/perpsTradingErrorText';
import { PerpsConfirmAction } from '../PerpsConfirmAction';
import { PerpsConfirmChange, PerpsConfirmView } from '../PerpsConfirmView';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';

const PREVIEW_REFRESH_MS = 10_000;

/**
 * The confirmation that moves margin into or out of an isolated position: the
 * size stays, the liquidation price moves. Confirm signs and sends the change
 * shown; one the market moved away from before Confirm is not signed, and the
 * new numbers are shown to confirm again. A reduce that would put the position
 * at risk of immediate liquidation cannot be confirmed.
 */
export const PerpsMarginConfirmScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack: () => void;
    direction: PerpsMarginChangeDirection;
    amount: BigNumber;
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
}> = ({ isOpen, onClose, onBack, direction, amount, position, details }) => {
    const { t } = useTranslation();
    const { service, walletId } = usePerpsTrading();
    const { market } = details;
    const symbol = market.symbol;
    const isAdd = direction === 'add';
    const intent: PerpsMarginChangeIntent = {
        marketId: market.marketIndex,
        direction,
        amountUsd: amount.toFixed()
    };

    const submit = usePerpsTradeSubmit({
        send: async () =>
            service!.submitMarginChange(service!.marginChangeSubmission(intent, preview.data!)),
        onFailed: kind => {
            if (kind === 'stalePreparedTransaction') preview.refetch();
        },
        toast: () => {
            const value = formatPerpsUsd(amount);
            return {
                pending: t(isAdd ? 'perps_toast_margin_adding' : 'perps_toast_margin_reducing', {
                    amount: value
                }),
                done: t(isAdd ? 'perps_toast_margin_added' : 'perps_toast_margin_reduced', {
                    amount: value
                }),
                failed: t('perps_toast_adjust_failed')
            };
        },
        onDone: onClose
    });

    const preview = useQuery<PerpsMarginChangeReview, PerpsTradingError>(
        [QueryKey.perpsClosePreview, walletId, 'margin', JSON.stringify(intent)],
        async () => {
            try {
                return await service!.previewMarginChange(intent);
            } catch (e) {
                throw await toPerpsTradingError(e);
            }
        },
        {
            enabled: service !== undefined,
            retry: false,
            refetchInterval: submit.isSubmitting ? false : PREVIEW_REFRESH_MS,
            refetchOnWindowFocus: false
        }
    );

    const review = preview.data;
    const previewError = preview.error ? perpsTradingFailureText(preview.error, t) : undefined;
    const isLong = (review?.side ?? position.side) === 'long';
    const riskError = review?.isImmediateRisk
        ? perpsTradingErrorText('immediateLiquidationRisk', t)
        : undefined;

    return (
        <Modal isOpen={isOpen} onClose={onClose} onBack={onBack} variant="content">
            <PerpsConfirmView
                image={details.image}
                title={t(
                    isAdd
                        ? isLong
                            ? 'perps_margin_add_confirm_long'
                            : 'perps_margin_add_confirm_short'
                        : isLong
                        ? 'perps_margin_reduce_confirm_long'
                        : 'perps_margin_reduce_confirm_short',
                    { symbol }
                )}
                rows={[
                    {
                        label: t(isAdd ? 'perps_confirm_you_pay' : 'perps_confirm_you_close'),
                        value: formatPerpsUsd(review?.amountUsd ?? amount)
                    },
                    {
                        label: t('perps_confirm_liquidation'),
                        value:
                            review?.liquidationUnavailableReason ||
                            !(position.liquidationPrice > 0) ? (
                                t('perps_confirm_unavailable')
                            ) : (
                                <PerpsConfirmChange
                                    from={formatPerpsPrice(position.liquidationPrice)}
                                    to={
                                        review?.liquidationPrice
                                            ? formatPerpsPrice(review.liquidationPrice.new)
                                            : undefined
                                    }
                                />
                            )
                    }
                ]}
                error={submit.error ?? riskError ?? previewError}
                action={
                    <PerpsConfirmAction
                        disabled={!review || review.isImmediateRisk}
                        loading={submit.isSubmitting}
                        onConfirm={submit.submit}
                    />
                }
            />
        </Modal>
    );
};
