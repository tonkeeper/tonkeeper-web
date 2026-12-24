import { FC } from 'react';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { perpsAutoCloseInvalidLegs } from '@tonkeeper/core/dist/service/perps/perpsAutoClose';
import {
    formatPerpsLeverage,
    formatPerpsPrice,
    formatPerpsPriceShort,
    formatPerpsToken,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsOpenMarketIntent } from '@tonkeeper/core/dist/service/perps/trading/perpsChainIntents';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { PerpsOpenOrderReview } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';
import { PERPS_TRADING_CONFIG } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingPlans';

import { usePerpsAnalytics } from '../../../../../hooks/analytics/perps';
import { useAppSdk } from '../../../../../hooks/appSdk';
import { useTranslation } from '../../../../../hooks/translation';
import { QueryKey } from '../../../../../libs/queryKey';
import { Modal } from '../../../../../primitives/Modal';
import { offerPerpsNotifications } from '../../../../../state/perps/perpsNotificationsOffer';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';
import { PerpsAutoCloseValue } from './PerpsAutoCloseSheet';
import { PerpsAutoCloseStaleToast, perpsAutoCloseStaleOf } from './PerpsAutoCloseStaleToast';
import { PerpsConfirmAction } from '../PerpsConfirmAction';
import { usePerpsTradeSubmit } from '../usePerpsTradeSubmit';
import { PerpsTradeConfirmView } from './PerpsTradeConfirmView';
import { perpsTradingErrorText } from './perpsTradingErrorText';

const PREVIEW_REFRESH_MS = 10_000;

/**
 * The confirmation of an order that opens a position: the planner prices it
 * from a fresh read, Confirm signs it with the trading key (asking for the
 * password when this session has none) and sends it, and the sheet closes
 * once the venue took it. The fill is read back after that, off screen.
 * An Auto Close trigger the price moves past turns red and a toast says it
 * needs an update; Confirm stays available, and the row opens Auto Close.
 */
export const PerpsTradeConfirmScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack: () => void;
    onDone: () => void;
    marketId: number;
    side: 'long' | 'short';
    symbol: string;
    image?: string;
    sizeDecimals: number;
    margin: BigNumber;
    leverage: number;
    limitPrice?: BigNumber;
    /** The live price, or a limit order's own: what the Auto Close triggers are checked against. */
    referencePrice?: BigNumber;
    autoClose: PerpsAutoCloseValue;
    onSend?: () => void;
    /** Opens Auto Close with the liquidation price of this order, when it is known. */
    onChangeAutoClose: (liquidationPrice?: BigNumber) => void;
}> = props => {
    const { t } = useTranslation();
    const { service, walletId } = usePerpsTrading();
    const analytics = usePerpsAnalytics();
    const sdk = useAppSdk();

    const intent: PerpsOpenMarketIntent = {
        marketId: props.marketId,
        side: props.side,
        marginUsd: props.margin.toFixed(),
        leverage: props.leverage,
        maxSlippage: PERPS_TRADING_CONFIG.maxSlippage,
        limitPrice: props.limitPrice?.toNumber(),
        autoClose:
            props.autoClose.takeProfitPrice || props.autoClose.stopLossPrice
                ? {
                      takeProfit: props.autoClose.takeProfitPrice && {
                          triggerPrice: props.autoClose.takeProfitPrice.toNumber()
                      },
                      stopLoss: props.autoClose.stopLossPrice && {
                          triggerPrice: props.autoClose.stopLossPrice.toNumber()
                      }
                  }
                : undefined,
        takeProfitROIPercent:
            props.autoClose.takeProfitPrice && props.autoClose.takeProfitRoiPercent?.toNumber(),
        stopLossROIPercent:
            props.autoClose.stopLossPrice && props.autoClose.stopLossRoiPercent?.toNumber()
    };

    const limit = props.limitPrice !== undefined;
    const submit = usePerpsTradeSubmit({
        send: async () => {
            props.onSend?.();
            const result = await service!.submitOpen(
                service!.openSubmission(intent, preview.data!)
            );
            if (result.kind === 'submitted') {
                offerPerpsNotifications(sdk).catch(e =>
                    console.warn('perps notifications offer failed', e)
                );
            }
            return analytics.orderSent(result, props.leverage);
        },
        toast: () => {
            const details = `${t(props.side === 'long' ? 'perps_toast_long' : 'perps_toast_short', {
                symbol: props.symbol
            })}: ${formatPerpsUsd(preview.data!.marginUsd)} · ${formatPerpsLeverage(
                props.leverage
            )}`;
            return {
                pending: `${t(limit ? 'perps_toast_placing' : 'perps_toast_opening')} ${details}`,
                done: `${t(limit ? 'perps_toast_order_placed' : 'perps_toast_opened')} ${details}`,
                failed: t(limit ? 'perps_toast_order_place_failed' : 'perps_toast_open_failed')
            };
        },
        // The leverage goes to the venue as its own step: when it lands and the order
        // does not, the market keeps the new leverage, and the text says so.
        leverageChanged: kind => {
            const leverage = formatPerpsLeverage(props.leverage);
            if (kind === 'rateLimited') {
                return t('perps_error_rate_limited_leverage_changed', { leverage });
            }
            if (kind === 'slippageExceeded' || kind === 'stalePreparedTransaction') {
                return t('perps_error_price_changed_leverage_changed', { leverage });
            }
            return t(
                limit
                    ? 'perps_error_place_failed_leverage_changed'
                    : 'perps_error_open_failed_leverage_changed',
                { leverage }
            );
        },
        onDone: props.onDone
    });

    const preview = useQuery<PerpsOpenOrderReview, PerpsTradingError>(
        [QueryKey.perpsOpenPreview, walletId, JSON.stringify(intent)],
        async () => {
            try {
                return await service!.previewOpen(intent);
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
    const previewError = preview.error ? perpsTradingErrorText(preview.error.kind, t) : undefined;
    const fee = review?.estimatedFeeUsd;
    const liquidation =
        review?.liquidationPrice !== undefined
            ? formatPerpsPrice(review.liquidationPrice)
            : review?.liquidationUnavailableReason
            ? null
            : undefined;

    const { takeProfitPrice, stopLossPrice } = props.autoClose;
    const referencePrice = props.referencePrice ?? review?.entryPrice;
    const invalid =
        referencePrice !== undefined
            ? perpsAutoCloseInvalidLegs({
                  side: props.side,
                  referencePrice,
                  liquidationPrice: review?.liquidationPrice,
                  takeProfitPrice,
                  stopLossPrice
              })
            : { takeProfit: false, stopLoss: false };

    return (
        <Modal
            isOpen={props.isOpen}
            onClose={props.onClose}
            onBack={props.onBack}
            variant="content"
        >
            <PerpsTradeConfirmView
                side={props.side}
                symbol={props.symbol}
                image={props.image}
                youPay={review && formatPerpsUsd(review.marginUsd + (fee ?? 0))}
                entryPrice={
                    review?.entryPrice !== undefined
                        ? formatPerpsPrice(review.entryPrice)
                        : undefined
                }
                leverage={formatPerpsLeverage(props.leverage)}
                liquidationPrice={liquidation}
                size={review && formatPerpsUsd(review.notionalUsd)}
                sizeInBase={
                    review && formatPerpsToken(review.baseSize, props.symbol, props.sizeDecimals)
                }
                fee={fee !== undefined ? { value: formatPerpsUsd(fee) } : undefined}
                autoClose={{
                    takeProfit: takeProfitPrice && {
                        text: `${t('perps_auto_close_tp')} ${formatPerpsPriceShort(
                            takeProfitPrice
                        )}`,
                        stale: invalid.takeProfit
                    },
                    stopLoss: stopLossPrice && {
                        text: `${t('perps_auto_close_sl')} ${formatPerpsPriceShort(stopLossPrice)}`,
                        stale: invalid.stopLoss
                    }
                }}
                onChangeAutoClose={() =>
                    props.onChangeAutoClose(
                        review?.liquidationPrice !== undefined
                            ? new BigNumber(review.liquidationPrice)
                            : undefined
                    )
                }
                error={submit.error ?? previewError}
                action={
                    <PerpsConfirmAction
                        disabled={!review}
                        loading={submit.isSubmitting}
                        onConfirm={submit.submit}
                    />
                }
            />
            <PerpsAutoCloseStaleToast
                stale={perpsAutoCloseStaleOf(invalid)}
                paused={submit.isSubmitting}
            />
        </Modal>
    );
};
