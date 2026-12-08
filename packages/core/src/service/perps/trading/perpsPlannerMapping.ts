import * as indices from './perpsClientOrderIndices';
import * as plannerContext from './perpsPlannerContext';
import * as limits from './perpsPlannerLimits';
import * as review from './perpsPlannerReview';
import * as plannerRules from './perpsPlannerRules';
import * as plannerSnapshot from './perpsPlannerSnapshot';

/**
 * Everything between tk-perps reads and chain-kit's planner, under one name:
 * the venue constants, the rules and account snapshot built from a screen,
 * the market snapshot built from the book, and the planner's reviews and
 * bounds in screen units.
 */
export const PerpsPlannerMapping = {
    quoteAsset: plannerRules.quoteAsset,
    venue: plannerRules.venue,
    priceSlippagePpm: plannerRules.priceSlippagePpm,
    tpslPriceSlippagePpm: plannerRules.tpslPriceSlippagePpm,
    tpslBufferPpm: plannerRules.tpslBufferPpm,
    removeMarginBufferPpm: plannerRules.removeMarginBufferPpm,
    minRemoveMarginBufferUsd: plannerRules.minRemoveMarginBufferUsd,
    minAdjustMarginUsd: plannerRules.minAdjustMarginUsd,
    freshnessPolicy: plannerRules.freshnessPolicy,
    nowUnixMs: plannerRules.nowUnixMs,
    slippagePpm: plannerRules.slippagePpm,
    initialMarginBps: plannerRules.initialMarginBps,
    positionId: plannerRules.positionId,
    tkPositionId: plannerRules.tkPositionId,
    side: plannerRules.side,
    tradeSide: plannerRules.tradeSide,
    bookSide: plannerRules.bookSide,
    rules: plannerRules.rules,
    integratorFees: plannerRules.integratorFees,

    reserveClientOrderIndices: indices.reserveClientOrderIndices,
    reviewClientOrderIndices: indices.reviewClientOrderIndices,
    orderRefs: indices.orderRefs,
    pendingRole: indices.pendingRole,

    context: plannerContext.context,
    restingOrders: plannerContext.restingOrders,
    autoCloseRestingOrders: plannerContext.autoCloseRestingOrders,
    positionState: plannerContext.positionState,
    category: plannerContext.category,
    orderType: plannerContext.orderType,
    status: plannerContext.status,

    snapshotNeed: plannerSnapshot.snapshotNeed,
    effectiveTakerFeePpm: plannerSnapshot.effectiveTakerFeePpm,
    displayedTakerFeePpm: plannerSnapshot.displayedTakerFeePpm,
    marketSnapshot: plannerSnapshot.marketSnapshot,
    markSnapshot: plannerSnapshot.markSnapshot,
    markPrice: plannerSnapshot.markPrice,

    openReview: review.openReview,
    closeReview: review.closeReview,
    addReview: review.addReview,
    closeSizeReview: review.closeSizeReview,
    liquidationChange: review.liquidationChange,
    marginReview: review.marginReview,
    autoCloseReview: review.autoCloseReview,
    autoClose: review.autoClose,

    minimumOpenMarginUsd: limits.minimumOpenMarginUsd,
    marginChangeLimits: limits.marginChangeLimits,
    sizeChangeLimits: limits.sizeChangeLimits
} as const;
