import { FC } from 'react';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsSizeChangeIntent } from '@tonkeeper/core/dist/service/perps/trading/perpsChainIntents';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import {
    PerpsPositionSummary,
    PerpsSizeChangeDirection
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';
import { PerpsSizeChangePreview } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';

import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { Modal } from '../../../../../primitives/Modal';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { perpsTradingFailureText } from '../open/perpsTradingErrorText';
import { PerpsConfirmAction } from '../PerpsConfirmAction';
import { PerpsConfirmChange, PerpsConfirmView } from '../PerpsConfirmView';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';

const PREVIEW_REFRESH_MS = 10_000;

/**
 * The confirmation that adds to or reduces an open position by a margin
 * amount: the planner prices the change, Confirm signs and sends the change
 * shown, and the sheet closes once the venue took it. A change the market
 * moved away from before Confirm is not signed: the new numbers are shown to
 * confirm again.
 */
export const PerpsSizeChangeConfirmScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack: () => void;
    direction: PerpsSizeChangeDirection;
    amount: BigNumber;
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
}> = ({ isOpen, onClose, onBack, direction, amount, position, details }) => {
    const { t } = useTranslation();
    const { service, walletId } = usePerpsTrading();
    const { market } = details;
    const symbol = market.symbol;
    const isAdd = direction === 'add';
    const intent: PerpsSizeChangeIntent = {
        marketId: market.marketIndex,
        direction,
        marginDeltaUsd: amount.toFixed()
    };

    const submit = usePerpsTradeSubmit({
        send: async () =>
            service!.submitSizeChange(service!.sizeChangeSubmission(intent, preview.data!)),
        onFailed: kind => {
            if (kind === 'stalePreparedTransaction') preview.refetch();
        },
        toast: () => {
            const name = [
                t(isLong ? 'perps_toast_long' : 'perps_toast_short', { symbol }),
                leverageText
            ]
                .filter(Boolean)
                .join(' · ');
            return {
                pending: `${t(isAdd ? 'perps_toast_increasing' : 'perps_toast_reducing')} ${name}`,
                done: `${t(isAdd ? 'perps_toast_increased' : 'perps_toast_reduced')} ${name}`,
                failed: t('perps_toast_adjust_failed')
            };
        },
        onDone: onClose
    });

    const preview = useQuery<PerpsSizeChangePreview, PerpsTradingError>(
        [QueryKey.perpsClosePreview, walletId, 'size', JSON.stringify(intent)],
        async () => {
            try {
                return await service!.previewSizeChange(intent);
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

    const review = preview.data?.review;
    const previewError = preview.error ? perpsTradingFailureText(preview.error, t) : undefined;
    const isLong = (review?.side ?? position.side) === 'long';
    const leverageText =
        review?.leverage === undefined ? undefined : formatPerpsLeverage(review.leverage);
    const title = t(
        isAdd
            ? isLong
                ? 'perps_edit_add_title_long'
                : 'perps_edit_add_title_short'
            : isLong
            ? 'perps_edit_reduce_title_long'
            : 'perps_edit_reduce_title_short',
        { symbol }
    );
    const change = (from: number, to: number | undefined, format: (value: number) => string) => (
        <PerpsConfirmChange from={format(from)} to={to === undefined ? undefined : format(to)} />
    );

    return (
        <Modal isOpen={isOpen} onClose={onClose} onBack={onBack} variant="content">
            <PerpsConfirmView
                image={details.image}
                title={title}
                rows={[
                    {
                        label: t(isAdd ? 'perps_confirm_you_pay' : 'perps_confirm_you_close'),
                        value: formatPerpsUsd(review?.marginDeltaUsd ?? amount)
                    },
                    {
                        label: t('perps_confirm_entry_price'),
                        value: isAdd
                            ? change(position.entryPrice, review?.entryPrice.new, formatPerpsPrice)
                            : formatPerpsPrice(position.entryPrice)
                    },
                    {
                        label: t('perps_open_leverage'),
                        value: review ? leverageText ?? t('perps_confirm_unavailable') : undefined
                    },
                    {
                        label: t('perps_confirm_liquidation'),
                        value:
                            review?.liquidationUnavailableReason || !(position.liquidationPrice > 0)
                                ? t('perps_confirm_unavailable')
                                : change(
                                      position.liquidationPrice,
                                      review?.liquidationPrice?.new,
                                      formatPerpsPrice
                                  )
                    },
                    {
                        label: t('perps_confirm_size'),
                        value: change(
                            position.notionalUsd,
                            review?.notionalUsd.new,
                            formatPerpsUsd
                        ),
                        sub: review && (
                            <span className="whitespace-nowrap">
                                ≈{' '}
                                {formatPerpsToken(review.baseSize.new, symbol, market.sizeDecimals)}
                            </span>
                        )
                    },
                    {
                        label: t('perps_confirm_fee'),
                        value:
                            review?.estimatedFeeUsd !== undefined
                                ? formatPerpsUsd(review.estimatedFeeUsd)
                                : undefined
                    },
                    ...(review?.cancelled ?? []).map(order => ({
                        label: t(
                            order.kind === 'takeProfit'
                                ? 'perps_confirm_cancels_take_profit'
                                : 'perps_confirm_cancels_stop_loss'
                        ),
                        value: formatPerpsPrice(order.triggerPrice),
                        sub: formatPerpsToken(order.baseAmount, symbol, market.sizeDecimals)
                    }))
                ]}
                error={submit.error ?? previewError}
                action={
                    <PerpsConfirmAction
                        disabled={!review}
                        loading={submit.isSubmitting}
                        onConfirm={submit.submit}
                    />
                }
            />
        </Modal>
    );
};
