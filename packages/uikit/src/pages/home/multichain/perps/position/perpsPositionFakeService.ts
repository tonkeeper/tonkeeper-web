import {
    PerpsMarginChangeIntent,
    PerpsSizeChangeIntent
} from '@tonkeeper/core/dist/service/perps/trading/perpsChainIntents';
import {
    PerpsCloseReview,
    PerpsMarginChangeLimits,
    PerpsMarginChangeReview,
    PerpsPositionSummary,
    PerpsSizeChangeLimits
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingModels';
import {
    PerpsSizeChangePreview,
    PerpsTradingService
} from '@tonkeeper/core/dist/service/perps/trading/perpsTradingService';

/**
 * A trading service that prices every review of one position at once, so a
 * component test shows the confirmations filled in. The liquidation price
 * keeps the position's maintenance distance: it moves by the margin per coin.
 */
export const perpsPositionFakeService = (position: PerpsPositionSummary): PerpsTradingService => {
    const { baseSize, marginUsd, notionalUsd, entryPrice, liquidationPrice } = position;
    const sign = position.side === 'long' ? 1 : -1;
    const maintenancePerCoin = marginUsd / baseSize - sign * (entryPrice - liquidationPrice);
    const liquidationAt = (margin: number, size: number) =>
        entryPrice - sign * (margin / size - maintenancePerCoin);

    const service = {
        previewClose: async (): Promise<PerpsCloseReview> => ({
            symbol: position.symbol,
            side: position.side,
            leverage: position.leverage,
            marginUsd,
            notionalUsd,
            baseSize,
            estimatedFeeUsd: 0,
            feeRatePercent: 0,
            estimatedPnlUsd: position.unrealizedPnlUsd,
            estimatedReceiveUsd: position.equityUsd
        }),
        sizeChangeLimits: async (): Promise<PerpsSizeChangeLimits> => ({
            maxAddUsd: 1_000_000,
            minReduceUsd: 1,
            maxReduceUsd: marginUsd,
            allocatedMarginUsd: marginUsd
        }),
        previewSizeChange: async (
            intent: PerpsSizeChangeIntent
        ): Promise<PerpsSizeChangePreview> => {
            const delta = Number(intent.marginDeltaUsd);
            const ratio = (intent.direction === 'add' ? 1 : -1) * (delta / marginUsd);
            const newSize = baseSize * (1 + ratio);
            const review = {
                symbol: position.symbol,
                direction: intent.direction,
                side: position.side,
                leverage: position.leverage,
                marginDeltaUsd: delta,
                entryPrice: { old: entryPrice, new: entryPrice },
                notionalUsd: { old: notionalUsd, new: notionalUsd * (1 + ratio) },
                baseSize: { old: baseSize, new: newSize },
                liquidationPrice: {
                    old: liquidationPrice,
                    new: liquidationAt(marginUsd * (1 + ratio), newSize)
                },
                estimatedFeeUsd: 0,
                feeRatePercent: 0,
                closesWholePosition: ratio <= -1
            };
            return { review };
        },
        marginChangeLimits: async (): Promise<PerpsMarginChangeLimits> => ({
            minUsd: 1,
            maxAddUsd: 1_000_000,
            maxReduceUsd: marginUsd / 2
        }),
        previewMarginChange: async (
            intent: PerpsMarginChangeIntent
        ): Promise<PerpsMarginChangeReview> => {
            const amount = Number(intent.amountUsd);
            const newMargin = marginUsd + (intent.direction === 'add' ? amount : -amount);
            return {
                symbol: position.symbol,
                direction: intent.direction,
                side: position.side,
                leverage: position.leverage,
                amountUsd: amount,
                allocatedMargin: { old: marginUsd, new: newMargin },
                liquidationPrice: {
                    old: liquidationPrice,
                    new: liquidationAt(newMargin, baseSize)
                },
                isImmediateRisk: false
            };
        },
        restingTriggerOrders: async () => []
    };
    return service as unknown as PerpsTradingService;
};
