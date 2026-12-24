import { FC, ReactNode, useEffect, useState } from 'react';
import BigNumber from 'bignumber.js';
import { perpsCanOpenWithFunds } from '@tonkeeper/core/dist/analytics/perps';

import { PerpsChartTimeframe } from '@tonkeeper/core/dist/service/perps/perpsCandles';
import { isPerpsOrderBelowMarketMinimum } from '@tonkeeper/core/dist/service/perps/perpsPositions';
import { PerpsPortfolioOrder } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

import { ModalCenterError, ModalCenterState } from '../../../../components/shared/ModalCenterState';
import {
    usePerpsAnalytics,
    usePerpsTradingDataErrorReport
} from '../../../../hooks/analytics/perps';
import { useTranslation } from '../../../../hooks/translation';
import IcExclamationmarkCircle28 from '../../../../icons/components/IcExclamationmarkCircle28';
import { cn } from '../../../../libs/css';
import { MultichainRoute } from '../../../../libs/routes';
import { SkeletonScope } from '../../../../primitives';
import { usePerpsMarketOpened } from '../../../../state/perps/perpsEntry';
import { openPerpsRegionSheet } from '../../../../state/perps/perpsRegionSheet';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../state/perps/usePerpsAccount';
import { usePerpsRegionRestricted } from '../../../../state/perps/usePerpsEnabled';
import { usePerpsMarketDetails } from '../../../../state/perps/usePerpsMarkets';
import { usePerpsMarkPrices } from '../../../../state/perps/usePerpsMarkPrices';
import { usePerpsOpenLeverage } from '../../../../state/perps/usePerpsOpenLeverage';
import { usePerpsOpenOrders, usePerpsPositions } from '../../../../state/perps/usePerpsPositions';
import { usePerpsTrading } from '../../../../state/perps/usePerpsTrading';
import { usePerpsTriggerOrders } from '../../../../state/perps/usePerpsTriggerOrders';
import { MultichainAssetAbout } from '../asset/MultichainAssetAbout';
import { PerpsChart, PerpsChartScrub } from './chart/PerpsChart';
import { PerpsChartFullscreen } from './chart/PerpsChartFullscreen';
import { PerpsChartReadout } from './chart/PerpsChartReadout';
import { usePerpsPositionMarkers } from './chart/usePerpsPositionMarkers';
import { PerpsOpenFlow } from './open/PerpsOpenFlow';
import { PerpsLimitOrderBlock } from './order/PerpsLimitOrderBlock';
import { PerpsLimitOrderAction, PerpsLimitOrderFlow } from './order/PerpsLimitOrderFlow';
import { PerpsMarginFlow } from './position/PerpsMarginFlow';
import { PerpsPositionAutoCloseFlow } from './position/PerpsPositionAutoCloseFlow';
import { PerpsPositionFlow } from './position/PerpsPositionFlow';
import { PerpsSharePosition } from './share/PerpsSharePosition';
import { PerpsChartControls, PerpsChartType } from './PerpsChartControls';
import { PerpsIntro } from './PerpsIntro';
import { PerpsMarketActionBar } from './PerpsMarketActionBar';
import { PerpsMarketHeader } from './PerpsMarketHeader';
import { PerpsMarketHero } from './PerpsMarketHero';
import { PerpsMarketInfo } from './PerpsMarketInfo';
import { PerpsPositionBlock } from './PerpsPositionBlock';
import { PerpsPositionOrders } from './PerpsPositionOrders';
import { PerpsRiskDisclosure } from './PerpsRiskDisclosure';
import { PerpsScreenHeader } from './PerpsScreenHeader';

/**
 * A market: price, chart, the position and the limit orders the account
 * holds on it, Info, About and the actions pinned under them.
 */
export const PerpsMarketScreen: FC<{ compact: boolean; marketId: number }> = ({
    compact,
    marketId
}) => {
    const { t } = useTranslation();
    const { data, isFetching, isError, isPreviousData, refetch } = usePerpsMarketDetails(marketId);
    const details = (!isPreviousData && data) || undefined;
    const markPrices = usePerpsMarkPrices(details ? [details.ticker] : [], details?.fetchedAtMs);
    const [timeframe, setTimeframe] = useState<PerpsChartTimeframe>('m5');
    const [chartType, setChartType] = useState<PerpsChartType>('candles');
    const [opening, setOpeningSide] = useState<'long' | 'short'>();
    const regionRestricted = usePerpsRegionRestricted();
    const analytics = usePerpsAnalytics();
    const { data: account } = usePerpsAccount();
    const { ensureTradingKey } = usePerpsTrading();
    const [preparingTrade, setPreparingTrade] = useState(false);
    const setOpening = async (side: 'long' | 'short' | undefined) => {
        if (preparingTrade) return;
        if (side) {
            void analytics.sideTapped(
                marketId,
                side,
                perpsCanOpenWithFunds(perpsAvailableBalance(account)?.toFixed()),
                perpsAvailableBalance(account)
            );
        }
        if (side && regionRestricted) {
            openPerpsRegionSheet({ source: 'config', flow: 'trade' });
            return;
        }
        // The service prices no order for an account that has no trading key yet,
        // as after a first deposit, so the key is registered before the form opens.
        if (side && account?.kind === 'active' && !account.hasL2Key) {
            setPreparingTrade(true);
            try {
                await ensureTradingKey();
            } catch {
                return;
            } finally {
                setPreparingTrade(false);
            }
        }
        setOpeningSide(side);
    };
    const [positionAction, setPositionAction] = useState<
        'edit' | 'cashOut' | 'margin' | 'autoClose' | 'share'
    >();
    const positionsQuery = usePerpsPositions();
    const position = positionsQuery.data?.find(held => held.marketId === marketId);
    // A disabled read is "loading" too in this react-query; only a read on its way counts.
    const positionsLoading = positionsQuery.isLoading && positionsQuery.fetchStatus !== 'idle';
    const positionGone = position === undefined;
    // A position closed by its trigger leaves no sheet waiting for the next one.
    useEffect(() => {
        if (positionGone) setPositionAction(undefined);
    }, [positionGone]);
    const { data: openOrders } = usePerpsOpenOrders();
    const orders = openOrders?.filter(held => held.marketId === marketId) ?? [];
    const [orderAction, setOrderAction] = useState<{
        item: PerpsPortfolioOrder;
        action: PerpsLimitOrderAction;
    }>();
    const positionMarkers = usePerpsPositionMarkers(position);
    const triggers = usePerpsTriggerOrders(position);
    const [scrub, setScrub] = useState<PerpsChartScrub | null>(null);
    const [chartFullscreen, setChartFullscreen] = useState(false);
    const [basicsOpen, setBasicsOpen] = useState(false);
    usePerpsTradingDataErrorReport('market', !details && !isFetching && isError, marketId);
    usePerpsMarketOpened(marketId);
    // Read ahead, so the order form opens at the remembered leverage, not at the default first.
    usePerpsOpenLeverage(marketId);

    // Mobile: the action bar is fixed to the viewport, so the page keeps room under it.
    const shellClass = cn(
        'flex flex-col bg-backgroundPage',
        compact ? 'min-h-full' : 'min-h-screen'
    );

    if (!details && !isFetching) {
        return (
            <MarketPageFallback className={shellClass}>
                {isError ? (
                    <ModalCenterError icon={<IcExclamationmarkCircle28 />} onRetry={refetch} />
                ) : (
                    <ModalCenterState
                        icon={<IcExclamationmarkCircle28 />}
                        title={t('perps_market_not_found')}
                    />
                )}
            </MarketPageFallback>
        );
    }

    const symbol = details?.market.symbol || '';
    // The live feed can take a few seconds to answer; the market snapshot stands in until then.
    const mark = new BigNumber(
        (details &&
            (markPrices[details.ticker] || details.market.markPrice || details.market.lastPrice)) ||
            NaN
    );
    const price = mark.gt(0) ? mark : undefined;

    return (
        <SkeletonScope loading={!details}>
            <div className={cn(shellClass, !compact && 'pb-[120px]')}>
                <PerpsMarketHeader
                    name={details?.name ?? ''}
                    onLearnBasics={() => setBasicsOpen(true)}
                />
                <PerpsMarketHero
                    image={details?.image}
                    snapshotPrice={details?.market.markPrice || details?.market.lastPrice}
                    snapshotChangePercent={details?.market.priceChange24h}
                    markPrice={details && markPrices[details.ticker]}
                    readout={
                        scrub && (
                            <PerpsChartReadout
                                candle={scrub.candle}
                                chartType={chartType}
                                firstClose={scrub.firstClose}
                            />
                        )
                    }
                />
                <div className="pt-6">
                    <PerpsChart
                        ticker={details?.ticker}
                        timeframe={timeframe}
                        chartType={chartType}
                        livePrice={details && markPrices[details.ticker]}
                        markers={positionMarkers}
                        operationsOf={
                            details && {
                                marketId,
                                symbol,
                                sizeDecimals: details.market.sizeDecimals
                            }
                        }
                        onScrub={setScrub}
                    />
                </div>
                <PerpsChartControls
                    timeframe={timeframe}
                    onTimeframeChange={setTimeframe}
                    chartType={chartType}
                    onChartTypeChange={setChartType}
                    fullscreen={false}
                    onFullscreenChange={compact && details ? setChartFullscreen : undefined}
                />
                <div className="border-b border-separatorCommon" />
                {(position || positionsLoading) &&
                    (details && position ? (
                        <>
                            <PerpsPositionBlock
                                position={position}
                                markPrice={Number(markPrices[details.ticker]) || undefined}
                                symbol={symbol}
                                sizeDecimals={details.market.sizeDecimals}
                                onAdjustMargin={() => setPositionAction('margin')}
                                onSetAutoClose={() => setPositionAction('autoClose')}
                                hasAutoClose={triggers.length > 0}
                                onShare={() => setPositionAction('share')}
                            />
                            <PerpsPositionOrders
                                position={position}
                                triggers={triggers}
                                onEdit={() => setPositionAction('autoClose')}
                            />
                        </>
                    ) : (
                        <PerpsPositionBlock position={undefined} symbol={symbol} sizeDecimals={0} />
                    ))}
                {details && (
                    <PerpsLimitOrderBlock
                        orders={orders}
                        onSelect={item => setOrderAction({ item, action: 'actions' })}
                    />
                )}
                <PerpsMarketInfo market={details?.market} />
                {details && (
                    <>
                        <MultichainAssetAbout
                            about={{
                                enabled: true,
                                text: details.about ?? t('perps_about_placeholder', { symbol })
                            }}
                        />
                        <PerpsRiskDisclosure />
                    </>
                )}
                <PerpsMarketActionBar
                    compact={compact}
                    onLong={() => setOpening('long')}
                    onShort={() => setOpening('short')}
                    preparing={preparingTrade}
                    position={
                        position
                            ? {
                                  onEdit: () => setPositionAction('edit'),
                                  onCashOut: () => setPositionAction('cashOut')
                              }
                            : undefined
                    }
                    limitOrder={
                        !position && orders[0]
                            ? {
                                  onEdit: () => setOrderAction({ item: orders[0], action: 'edit' }),
                                  onCancel: () =>
                                      setOrderAction({ item: orders[0], action: 'cancel' }),
                                  editDisabled:
                                      details !== undefined &&
                                      isPerpsOrderBelowMarketMinimum(
                                          orders[0].order,
                                          details.market
                                      )
                              }
                            : undefined
                    }
                />
                {basicsOpen && <PerpsIntro mode="basics" onClose={() => setBasicsOpen(false)} />}
                {details && chartFullscreen && compact && (
                    <PerpsChartFullscreen
                        details={details}
                        livePrice={markPrices[details.ticker]}
                        timeframe={timeframe}
                        onTimeframeChange={setTimeframe}
                        chartType={chartType}
                        onChartTypeChange={setChartType}
                        escapeBlocked={
                            opening !== undefined ||
                            positionAction !== undefined ||
                            orderAction !== undefined
                        }
                        onExit={() => setChartFullscreen(false)}
                        onLong={() => setOpening('long')}
                        onShort={() => setOpening('short')}
                        position={position}
                        onEdit={() => setPositionAction('edit')}
                        onCashOut={() => setPositionAction('cashOut')}
                    />
                )}
                {details && position && positionAction === 'margin' && (
                    <PerpsMarginFlow
                        isOpen
                        onClose={() => setPositionAction(undefined)}
                        position={position}
                        details={details}
                        price={price}
                    />
                )}
                {details && position && positionAction === 'autoClose' && (
                    <PerpsPositionAutoCloseFlow
                        isOpen
                        onClose={() => setPositionAction(undefined)}
                        position={position}
                        details={details}
                        price={price}
                    />
                )}
                {details && position && positionAction === 'share' && (
                    <PerpsSharePosition
                        isOpen
                        onClose={() => setPositionAction(undefined)}
                        position={position}
                        name={details.name}
                        image={details.image}
                        markPrice={price?.toNumber()}
                    />
                )}
                {details &&
                    position &&
                    (positionAction === 'edit' || positionAction === 'cashOut') && (
                        <PerpsPositionFlow
                            isOpen
                            onClose={() => setPositionAction(undefined)}
                            action={positionAction}
                            position={position}
                            details={details}
                            price={price}
                        />
                    )}
                {details && orderAction && (
                    <PerpsLimitOrderFlow
                        onClose={() => setOrderAction(undefined)}
                        item={orderAction.item}
                        details={details}
                        price={price}
                        action={orderAction.action}
                    />
                )}
                {details && opening && (
                    <PerpsOpenFlow
                        isOpen
                        onClose={() => setOpening(undefined)}
                        side={opening}
                        details={details}
                    />
                )}
            </div>
        </SkeletonScope>
    );
};

const MarketPageFallback: FC<{ className: string; children: ReactNode }> = ({
    className,
    children
}) => {
    return (
        <div className={className}>
            <PerpsScreenHeader backTo={MultichainRoute.perps} />
            <div className="flex flex-1 flex-col items-center justify-center">{children}</div>
        </div>
    );
};
