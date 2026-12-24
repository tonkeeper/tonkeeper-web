import { FC, useState, useRef } from 'react';
import BigNumber from 'bignumber.js';

import { perpsAutoCloseFault } from '@tonkeeper/core/dist/service/perps/perpsAutoClose';
import { formatPerpsPriceShort } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketDetails } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { PerpsBalanceRowState } from '../../../../../hooks/analytics/perps';
import { useTranslation } from '../../../../../hooks/translation';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import { usePerpsDepositSources } from '../../../../../state/perps/usePerpsDeposit';
import { usePerpsMarkPrices } from '../../../../../state/perps/usePerpsMarkPrices';
import { usePerpsOpenLeverage } from '../../../../../state/perps/usePerpsOpenLeverage';
import { PerpsDepositFlow } from '../deposit/PerpsDepositFlow';
import {
    PerpsAutoCloseSheet,
    PerpsAutoCloseValue,
    perpsAutoCloseResolved,
    perpsAutoCloseUnreachable
} from './PerpsAutoCloseSheet';
import { PerpsLeverageSheet } from './PerpsLeverageSheet';
import { PerpsLimitPriceSheet } from './PerpsLimitPriceSheet';
import { PerpsOpenFormScreen } from './PerpsOpenFormScreen';
import { PerpsOrderType } from './PerpsOrderTitle';
import { usePerpsOrderFormReports } from './usePerpsOrderFormReports';
import { PerpsOrderTypeSheet } from './PerpsOrderTypeSheet';
import { PerpsTradeConfirmScreen } from './PerpsTradeConfirmScreen';
import { usePerpsLiquidationPreview, usePerpsLiquidationPrice } from './usePerpsLiquidationPreview';
import { usePerpsOpenMinimumMargin } from './usePerpsOpenMinimumMargin';

const DEFAULT_LEVERAGE = 20;
const MINIMUM_MARGIN_USD = 1;
const NO_MARGIN = new BigNumber(0);

/**
 * The size above the market's smallest order a planned preview keeps: the
 * venue rounds the base size down to its step, at a limit price below the
 * market too, and a preview planned at the bare minimum is refused.
 */
const MINIMUM_SIZE_HEADROOM = 1.25;

/**
 * A margin the market's smallest order clears at this leverage with room to
 * spare: what the liquidation price is planned with when less is typed. An
 * isolated position's liquidation price does not depend on its size.
 */
const minimumMarginOf = (minSizeQuote: string, leverage: number): BigNumber => {
    const forSmallestOrder = new BigNumber(minSizeQuote)
        .times(MINIMUM_SIZE_HEADROOM)
        .div(leverage)
        .decimalPlaces(2, BigNumber.ROUND_UP);
    return BigNumber.max(MINIMUM_MARGIN_USD, forSmallestOrder.isFinite() ? forSmallestOrder : 0);
};

/**
 * Opening a position on a market: the form, the sheets of its order type,
 * limit price, leverage and Auto Close, and a deposit one tap away.
 */
export const PerpsOpenFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    side: 'long' | 'short';
    details: PerpsMarketDetails;
}> = ({ isOpen, onClose, side, details }) => {
    const { t } = useTranslation();
    const { market, ticker } = details;
    const { data: account } = usePerpsAccount();
    // Loaded ahead, so Deposit replaces this sheet at once instead of after a blank moment.
    usePerpsDepositSources();
    const livePrice = usePerpsMarkPrices([ticker], details.fetchedAtMs)[ticker];
    const [depositOpen, setDepositOpen] = useState(false);
    const balanceRowState = useRef<PerpsBalanceRowState>();
    const [leverageOpen, setLeverageOpen] = useState(false);
    /** The margin typed and the leverage on the ruler while the leverage sheet is open. */
    const [leverageMargin, setLeverageMargin] = useState(() => new BigNumber(0));
    const [sheetLeverage, setSheetLeverage] = useState(1);
    const maxLeverage = Math.max(1, Math.floor(market.maxLeverage));
    const remembered = usePerpsOpenLeverage(market.marketIndex);
    const [chosenLeverage, setLeverage] = useState<number>();
    const leverage =
        chosenLeverage ??
        Math.max(1, Math.min(remembered.leverage ?? DEFAULT_LEVERAGE, maxLeverage));
    // The type the open sheet marks: Limit while its price is still being set, before limitPrice exists.
    const [orderTypeShown, setOrderTypeShown] = useState<PerpsOrderType>();
    const [limitPriceOpen, setLimitPriceOpen] = useState(false);
    /** Set for a limit order; a market order has none. */
    const [limitPrice, setLimitPrice] = useState<BigNumber>();
    /** A leg typed as a return on margin keeps it; its price follows the order's price and leverage. */
    const [autoClose, setAutoClose] = useState<PerpsAutoCloseValue>({});
    /** The margin typed when the Auto Close sheet opened; unset while it is closed. */
    const [autoCloseMargin, setAutoCloseMargin] = useState<BigNumber>();
    /** The confirm's liquidation price, when the Auto Close sheet opened from there. */
    const [autoCloseLiquidation, setAutoCloseLiquidation] = useState<BigNumber>();
    /** The margin under review; unset while the form is in front. */
    const [reviewMargin, setReviewMargin] = useState<BigNumber>();
    /** The triggers under review, priced when the review opened so a moving price does not re-plan it. */
    const [reviewAutoClose, setReviewAutoClose] = useState<PerpsAutoCloseValue>({});
    const lastPrice = new BigNumber(livePrice || market.markPrice || market.lastPrice);
    const price = lastPrice.isFinite() && lastPrice.gt(0) ? lastPrice : undefined;
    const orderPrice = limitPrice ?? price;
    const symbol = market.symbol;
    const pricedAutoClose = perpsAutoCloseResolved(autoClose, {
        side,
        referencePrice: orderPrice,
        leverage,
        priceDecimals: market.priceDecimals
    });
    const autoCloseLabel = [
        pricedAutoClose.takeProfitPrice &&
            `${t('perps_auto_close_tp')} ${formatPerpsPriceShort(pricedAutoClose.takeProfitPrice)}`,
        pricedAutoClose.stopLossPrice &&
            `${t('perps_auto_close_sl')} ${formatPerpsPriceShort(pricedAutoClose.stopLossPrice)}`
    ]
        .filter(Boolean)
        .join(' / ');
    const available = perpsAvailableBalance(account);
    const minimumMargin = usePerpsOpenMinimumMargin({
        marketId: market.marketIndex,
        side,
        leverage,
        limitPrice
    });
    const hasStopLoss =
        autoClose.stopLossPrice !== undefined || autoClose.stopLossRoiPercent !== undefined;
    const plannedLiquidation = usePerpsLiquidationPrice({
        enabled: autoCloseMargin !== undefined || hasStopLoss,
        marketId: market.marketIndex,
        side,
        margin: NO_MARGIN,
        minimumMargin: next => minimumMarginOf(market.minSizeQuote, next),
        leverage,
        limitPrice
    });
    const orderLiquidation =
        typeof plannedLiquidation === 'number' ? new BigNumber(plannedLiquidation) : undefined;
    const stopLossPastLiquidation =
        orderLiquidation !== undefined &&
        orderPrice !== undefined &&
        pricedAutoClose.stopLossPrice !== undefined &&
        ['mustBeAboveLiquidation', 'mustBeBelowLiquidation'].includes(
            perpsAutoCloseFault({
                side,
                leg: 'stopLoss',
                referencePrice: orderPrice,
                triggerPrice: pricedAutoClose.stopLossPrice,
                liquidationPrice: orderLiquidation
            }) ?? ''
        );
    const liquidationPrice = usePerpsLiquidationPreview({
        enabled: leverageOpen,
        marketId: market.marketIndex,
        side,
        margin: leverageMargin,
        minimumMargin: next => minimumMarginOf(market.minSizeQuote, next),
        leverage: sheetLeverage,
        limitPrice
    });

    const reports = usePerpsOrderFormReports({
        marketId: market.marketIndex,
        side,
        leverage,
        limitPrice: limitPrice?.toFixed(),
        available,
        minimumMargin,
        formShown: !depositOpen
    });

    if (depositOpen) {
        return (
            <PerpsDepositFlow
                isOpen={isOpen}
                onClose={() => setDepositOpen(false)}
                source="open_position"
                balanceRowState={balanceRowState.current}
            />
        );
    }

    return (
        <>
            <PerpsOpenFormScreen
                isOpen={isOpen}
                onClose={() => {
                    if (reviewMargin === undefined) reports.closed();
                    onClose();
                }}
                onSnapshot={reports.onSnapshot}
                side={side}
                symbol={symbol}
                sizeDecimals={market.sizeDecimals}
                price={price}
                limitPrice={limitPrice}
                available={available}
                leverage={leverage}
                minimumMargin={minimumMargin}
                autoClose={autoCloseLabel || undefined}
                onChangeOrderType={() => setOrderTypeShown(limitPrice ? 'limit' : 'market')}
                onChangeLimitPrice={() => setLimitPriceOpen(true)}
                onChangeLeverage={margin => {
                    setLeverageMargin(margin);
                    setSheetLeverage(leverage);
                    setLeverageOpen(true);
                }}
                onChangeAutoClose={margin => {
                    setAutoCloseLiquidation(undefined);
                    setAutoCloseMargin(margin);
                }}
                onDeposit={() => {
                    balanceRowState.current = reports.balanceRowState();
                    setDepositOpen(true);
                }}
                onReview={margin => {
                    // A return typed before the leverage or price changed may no longer be
                    // reachable, and a stop loss may now sit past liquidation: the sheet shows
                    // why instead of a review the venue refuses.
                    if (
                        perpsAutoCloseUnreachable(autoClose, pricedAutoClose) ||
                        stopLossPastLiquidation
                    ) {
                        setAutoCloseLiquidation(undefined);
                        setAutoCloseMargin(margin);
                        return;
                    }
                    setReviewAutoClose(pricedAutoClose);
                    setReviewMargin(margin);
                }}
            />
            {leverageOpen && (
                <PerpsLeverageSheet
                    isOpen={isOpen}
                    onClose={() => setLeverageOpen(false)}
                    leverage={leverage}
                    maxLeverage={maxLeverage}
                    liquidationPrice={liquidationPrice}
                    onLeverageChange={setSheetLeverage}
                    onApply={next => {
                        setLeverage(next);
                        setLeverageOpen(false);
                    }}
                />
            )}
            {autoCloseMargin && (
                <PerpsAutoCloseSheet
                    isOpen={isOpen}
                    onClose={() => setAutoCloseMargin(undefined)}
                    side={side}
                    referencePrice={orderPrice}
                    orderType={limitPrice ? 'limit' : 'market'}
                    leverage={leverage}
                    priceDecimals={market.priceDecimals}
                    liquidationPrice={autoCloseLiquidation ?? orderLiquidation}
                    margin={autoCloseMargin}
                    value={autoClose}
                    onApply={next => {
                        setAutoClose(next);
                        if (reviewMargin) setReviewAutoClose(next);
                        setAutoCloseMargin(undefined);
                    }}
                />
            )}
            {reviewMargin && (
                <PerpsTradeConfirmScreen
                    isOpen={isOpen}
                    onClose={onClose}
                    onBack={() => setReviewMargin(undefined)}
                    onDone={onClose}
                    marketId={market.marketIndex}
                    side={side}
                    symbol={symbol}
                    image={details.image}
                    sizeDecimals={market.sizeDecimals}
                    margin={reviewMargin}
                    leverage={leverage}
                    limitPrice={limitPrice}
                    referencePrice={orderPrice}
                    autoClose={reviewAutoClose}
                    onSend={() => remembered.remember(leverage)}
                    onChangeAutoClose={liquidation => {
                        setAutoCloseLiquidation(liquidation);
                        setAutoCloseMargin(reviewMargin);
                    }}
                />
            )}
            {orderTypeShown && (
                <PerpsOrderTypeSheet
                    isOpen={isOpen}
                    onClose={() => setOrderTypeShown(undefined)}
                    orderType={orderTypeShown}
                    onSelect={orderType => {
                        setOrderTypeShown(undefined);
                        if (orderType === 'limit') {
                            setLimitPriceOpen(true);
                        } else {
                            setLimitPrice(undefined);
                        }
                    }}
                />
            )}
            {limitPriceOpen && (
                <PerpsLimitPriceSheet
                    isOpen={isOpen}
                    onClose={() => setLimitPriceOpen(false)}
                    side={side}
                    referencePrice={price}
                    priceDecimals={market.priceDecimals}
                    limitPrice={limitPrice}
                    autoClose={{
                        takeProfitPrice: autoClose.takeProfitRoiPercent
                            ? undefined
                            : autoClose.takeProfitPrice,
                        stopLossPrice: autoClose.stopLossRoiPercent
                            ? undefined
                            : autoClose.stopLossPrice
                    }}
                    onChangeOrderType={() => {
                        setLimitPriceOpen(false);
                        setOrderTypeShown('limit');
                    }}
                    onApply={next => {
                        setLimitPrice(next);
                        setLimitPriceOpen(false);
                    }}
                />
            )}
        </>
    );
};
