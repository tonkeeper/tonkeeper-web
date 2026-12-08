import { FC } from 'react';
import { useQuery } from '@tanstack/react-query';

import {
    formatPerpsLeverage,
    formatPerpsPriceChange,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import {
    PerpsCloseReview,
    PerpsPositionSummary
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { Modal } from '../../../../../primitives/Modal';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { diffColorClass } from '../../multichain-utils';
import { perpsTradingFailureText } from '../open/perpsTradingErrorText';
import { PerpsConfirmAction } from '../PerpsConfirmAction';
import { PerpsConfirmView } from '../PerpsConfirmView';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';

const PREVIEW_REFRESH_MS = 10_000;

const signedUsd = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPerpsUsd(Math.abs(value))}`;

/**
 * The confirmation that closes a whole position at the market: the planner
 * prices the close, Confirm signs and sends the close shown, and the sheet
 * closes once the venue took it. A close the market moved away from before
 * Confirm is not signed: the new numbers are shown to confirm again.
 */
export const PerpsCashOutScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    position: PerpsPositionSummary;
    details: PerpsMarketDetails;
}> = ({ isOpen, onClose, position, details }) => {
    const { t } = useTranslation();
    const { service, walletId } = usePerpsTrading();
    const { market } = details;
    const marketId = market.marketIndex;
    const symbol = market.symbol;

    const submit = usePerpsTradeSubmit({
        send: async () => service!.submitClose(service!.closeSubmission(marketId, preview.data!)),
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
                pending: `${t('perps_toast_closing')} ${name}`,
                done: `${t('perps_toast_closed')} ${name}`,
                failed: t('perps_toast_close_failed')
            };
        },
        onDone: onClose
    });

    const preview = useQuery<PerpsCloseReview, PerpsTradingError>(
        [QueryKey.perpsClosePreview, walletId, marketId],
        async () => {
            try {
                return await service!.previewClose(marketId);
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
    const leverage = review ? review.leverage : undefined;
    const leverageText = leverage === undefined ? undefined : formatPerpsLeverage(leverage);
    const pnl = review?.estimatedPnlUsd ?? position.unrealizedPnlUsd;
    const margin = review?.marginUsd ?? position.marginUsd;
    const roi =
        review && margin > 0
            ? (pnl / margin) * 100
            : position.roiPercent ?? (margin > 0 ? (pnl / margin) * 100 : 0);

    return (
        <Modal isOpen={isOpen} onClose={onClose} variant="content">
            <PerpsConfirmView
                image={details.image}
                title={t(isLong ? 'perps_confirm_close_long' : 'perps_confirm_close_short', {
                    symbol
                })}
                rows={[
                    {
                        label: t('perps_confirm_position'),
                        value: formatPerpsUsd(position.equityUsd)
                    },
                    {
                        label: t('perps_open_leverage'),
                        value: review ? leverageText ?? t('perps_confirm_unavailable') : undefined
                    },
                    {
                        label: t('perps_confirm_size'),
                        value: formatPerpsUsd(review?.notionalUsd ?? position.notionalUsd),
                        sub: `≈ ${formatPerpsToken(
                            review?.baseSize ?? position.baseSize,
                            symbol,
                            market.sizeDecimals
                        )}`
                    },
                    {
                        label: t('perps_confirm_fee'),
                        value:
                            review?.estimatedFeeUsd !== undefined
                                ? formatPerpsUsd(review.estimatedFeeUsd)
                                : undefined
                    },
                    {
                        label: t('perps_confirm_pnl'),
                        value: (
                            <span className={diffColorClass(String(pnl))}>{signedUsd(pnl)}</span>
                        ),
                        sub: formatPerpsPriceChange(roi)
                    },
                    {
                        label: t('perps_confirm_you_receive'),
                        value:
                            review?.estimatedReceiveUsd !== undefined
                                ? formatPerpsUsd(review.estimatedReceiveUsd)
                                : undefined
                    }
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
