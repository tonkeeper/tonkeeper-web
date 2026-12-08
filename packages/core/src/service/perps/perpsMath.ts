import BigNumber from 'bignumber.js';
import { PositionSide } from '../../perpsApiGenerated';

const direction = (side: PositionSide) => (side === 'long' ? 1 : -1);

/** Price move over the last 24 h that a `changePercent` implies. */
export const perpsChangeAmount = (
    price: BigNumber.Value,
    changePercent: BigNumber.Value
): BigNumber => {
    const factor = new BigNumber(changePercent).div(100).plus(1);
    if (factor.lte(0.01)) {
        return new BigNumber(0);
    }
    return new BigNumber(price).minus(new BigNumber(price).div(factor));
};

/**
 * 24h change for a live price. The snapshot's price and percent pin the
 * baseline of 24 h ago, and the live price is compared with that same
 * baseline. The baseline drifts as the window slides until the next
 * snapshot re-anchors it.
 */
export const perpsChangePercent = (args: {
    livePrice: BigNumber.Value;
    snapshotPrice: BigNumber.Value;
    snapshotChangePercent: BigNumber.Value;
}): BigNumber => {
    const snapshotChangePercent = new BigNumber(args.snapshotChangePercent);
    const factor = snapshotChangePercent.div(100).plus(1);
    const snapshotPrice = new BigNumber(args.snapshotPrice);
    const livePrice = new BigNumber(args.livePrice);
    if (factor.lte(0.01) || !snapshotPrice.gt(0) || !livePrice.gt(0)) {
        return snapshotChangePercent;
    }
    const baseline = snapshotPrice.div(factor);
    return livePrice.div(baseline).minus(1).times(100);
};

/*
 * A take-profit or stop-loss leg's ROI is on the initial margin, the entry
 * notional over leverage: the price move times leverage. The venue's margin
 * drifts with the mark and with funding; this does not, so a resting trigger
 * keeps reading as the same percent while the entry and leverage hold.
 */

export const perpsTriggerPnlUsd = (args: {
    side: PositionSide;
    entryPrice: BigNumber.Value;
    baseAmount: BigNumber.Value;
    triggerPrice: BigNumber.Value;
}): BigNumber =>
    new BigNumber(args.triggerPrice)
        .minus(args.entryPrice)
        .times(args.baseAmount)
        .times(direction(args.side));

/** `undefined` without an entry price or leverage. */
export const perpsTriggerRoiPercent = (args: {
    side: PositionSide;
    entryPrice: BigNumber.Value;
    leverage: BigNumber.Value;
    triggerPrice: BigNumber.Value;
}): BigNumber | undefined => {
    const entryPrice = new BigNumber(args.entryPrice);
    const leverage = new BigNumber(args.leverage);
    if (!entryPrice.gt(0) || !leverage.gt(0)) {
        return undefined;
    }
    return new BigNumber(args.triggerPrice)
        .div(entryPrice)
        .minus(1)
        .times(leverage)
        .times(100)
        .times(direction(args.side));
};

/** The trigger price at which a leg reaches `roiPercent`. */
export const perpsTriggerPriceForRoi = (args: {
    side: PositionSide;
    entryPrice: BigNumber.Value;
    leverage: BigNumber.Value;
    roiPercent: BigNumber.Value;
}): BigNumber | undefined => {
    const entryPrice = new BigNumber(args.entryPrice);
    const leverage = new BigNumber(args.leverage);
    if (!entryPrice.gt(0) || !leverage.gt(0)) {
        return undefined;
    }
    const move = new BigNumber(args.roiPercent).div(100).div(leverage).times(direction(args.side));
    return entryPrice.times(move.plus(1));
};

/**
 * Cuts an ROI to two decimals towards zero, so a typed `12.34%` is never
 * shown as `12.35%`. It first settles at ten decimals, which absorbs the
 * noise of the round trip through a trigger price.
 */
export const perpsCutToHundredths = (percent: BigNumber.Value): BigNumber => {
    const value = new BigNumber(percent);
    const cut = value
        .abs()
        .decimalPlaces(10, BigNumber.ROUND_HALF_UP)
        .decimalPlaces(2, BigNumber.ROUND_DOWN);
    return value.isNegative() ? cut.negated() : cut;
};

/** The position's leverage, or notional over margin when the venue reports none. */
export const perpsEffectiveLeverage = (args: {
    leverage?: BigNumber.Value;
    marginUsd: BigNumber.Value;
    notionalUsd: BigNumber.Value;
}): BigNumber | undefined => {
    if (args.leverage !== undefined && new BigNumber(args.leverage).gt(0)) {
        return new BigNumber(args.leverage);
    }
    const margin = new BigNumber(args.marginUsd);
    const notional = new BigNumber(args.notionalUsd);
    if (!margin.gt(0) || !notional.gt(0)) {
        return undefined;
    }
    return notional.div(margin);
};

/** What closing `baseAmount` of a position at `triggerPrice` would realize. */
export const perpsTriggerProjection = (args: {
    side: PositionSide;
    entryPrice: BigNumber.Value;
    leverage?: BigNumber.Value;
    marginUsd: BigNumber.Value;
    notionalUsd: BigNumber.Value;
    triggerPrice: BigNumber.Value;
    baseAmount: BigNumber.Value;
}): { pnlUsd: BigNumber; roePercent?: BigNumber } => {
    const leverage = perpsEffectiveLeverage(args);
    return {
        pnlUsd: perpsTriggerPnlUsd(args),
        roePercent: leverage && perpsTriggerRoiPercent({ ...args, leverage })
    };
};
