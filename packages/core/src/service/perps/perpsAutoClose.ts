import BigNumber from 'bignumber.js';
import { PositionSide } from '../../perpsApiGenerated';

export type PerpsAutoCloseLeg = 'takeProfit' | 'stopLoss';

export type PerpsAutoCloseFault =
    /** The trigger is on the wrong side of the reference price: it must be above it. */
    | 'mustBeAbove'
    | 'mustBeBelow'
    /** A stop the liquidation price is reached before: it must be above that price. */
    | 'mustBeAboveLiquidation'
    | 'mustBeBelowLiquidation'
    | 'notAPrice';

/**
 * Why a trigger price cannot be set, if it cannot. A take profit sits on the
 * winning side of the reference price and a stop loss on the losing side,
 * short of the liquidation price when one is known.
 */
export const perpsAutoCloseFault = (args: {
    side: PositionSide;
    leg: PerpsAutoCloseLeg;
    /** The price the position opens at: the current price, or a limit order's own. */
    referencePrice: BigNumber.Value;
    triggerPrice: BigNumber.Value;
    liquidationPrice?: BigNumber.Value;
}): PerpsAutoCloseFault | undefined => {
    const trigger = new BigNumber(args.triggerPrice);
    const reference = new BigNumber(args.referencePrice);
    if (!trigger.isFinite() || !trigger.gt(0) || !reference.gt(0)) return 'notAPrice';

    const above = (args.side === 'long') === (args.leg === 'takeProfit');
    if (above ? !trigger.gt(reference) : !trigger.lt(reference)) {
        return above ? 'mustBeAbove' : 'mustBeBelow';
    }
    if (args.leg === 'stopLoss' && args.liquidationPrice !== undefined) {
        const liquidation = new BigNumber(args.liquidationPrice);
        if (liquidation.gt(0)) {
            if (args.side === 'long' && !trigger.gt(liquidation)) return 'mustBeAboveLiquidation';
            if (args.side === 'short' && !trigger.lt(liquidation)) return 'mustBeBelowLiquidation';
        }
    }
    return undefined;
};

/**
 * The legs a price has left on the wrong side, or past the liquidation
 * price: such a trigger cannot rest on the position. Nothing is invalid
 * while the price is unknown.
 */
export const perpsAutoCloseInvalidLegs = (args: {
    side: PositionSide;
    referencePrice: BigNumber.Value;
    liquidationPrice?: BigNumber.Value;
    takeProfitPrice?: BigNumber.Value;
    stopLossPrice?: BigNumber.Value;
}): Record<PerpsAutoCloseLeg, boolean> => {
    const known = new BigNumber(args.referencePrice).gt(0);
    const invalid = (leg: PerpsAutoCloseLeg, triggerPrice: BigNumber.Value | undefined) =>
        known &&
        triggerPrice !== undefined &&
        perpsAutoCloseFault({
            side: args.side,
            leg,
            referencePrice: args.referencePrice,
            triggerPrice,
            liquidationPrice: args.liquidationPrice
        }) !== undefined;
    return {
        takeProfit: invalid('takeProfit', args.takeProfitPrice),
        stopLoss: invalid('stopLoss', args.stopLossPrice)
    };
};

/**
 * The legs a limit price leaves behind: a trigger the order's own price has
 * already reached cannot rest on the position it opens.
 */
export const perpsAutoCloseLegsPassed = (args: {
    side: PositionSide;
    limitPrice: BigNumber.Value;
    takeProfitPrice?: BigNumber.Value;
    stopLossPrice?: BigNumber.Value;
}): Record<PerpsAutoCloseLeg, boolean> =>
    perpsAutoCloseInvalidLegs({
        side: args.side,
        referencePrice: args.limitPrice,
        takeProfitPrice: args.takeProfitPrice,
        stopLossPrice: args.stopLossPrice
    });
