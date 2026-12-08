import { PerpsPositionSummary } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';

/** A long BTC position in profit, as the mockups show it. */
export const PERPS_FLOW_POSITION: PerpsPositionSummary = {
    positionId: '1',
    marketId: 1,
    symbol: 'BTC',
    side: 'long',
    baseSize: 0.00781,
    notionalUsd: 540,
    marginUsd: 20,
    equityUsd: 20.5,
    leverage: 27,
    roiPercent: 2.5,
    entryPrice: 66541.7,
    liquidationPrice: 64141.75,
    unrealizedPnlUsd: 0.5,
    realizedPnlUsd: 0
};
