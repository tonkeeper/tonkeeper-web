import type { OpenPositionDetail, PositionState, TradingScreen } from '../../../perpsApiGenerated';
import { PerpsApi, toPerpsApiError } from '../perpsApi';
import { perpsWireIndex } from '../perpsWireIndex';
import { PerpsBackendMapping } from './perpsBackendMapping';
import { tkPositionId } from './perpsPlannerRules';
import type { PerpsServerClock } from './perpsServerClock';
import type {
    PerpsAccountSnapshot,
    PerpsTradeSide,
    PerpsTriggerOrderSummary
} from './perpsTradingModels';

/** What the trading service reads the venue through after an operation was sent. */
export interface PerpsTradingReads {
    readonly walletId: string;
    readonly api: PerpsApi;
    readonly serverClock: PerpsServerClock;
    /** Issues a new read-only token; `false` when none could be issued. */
    readonly reissueReadOnlyToken: () => Promise<boolean>;
}

export const loadTradingScreen = async (
    deps: PerpsTradingReads,
    marketId: number
): Promise<TradingScreen> => {
    const read = () => deps.api.screens.getTradingScreen({ market: marketId });
    try {
        return await read();
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (!error.isReadOnlyTokenUnavailable || !(await deps.reissueReadOnlyToken())) throw error;
        return read();
    }
};

export const loadPositionState = (
    deps: PerpsTradingReads,
    marketId: number,
    clientOrderIndex: bigint
): Promise<PositionState> =>
    deps.api.positions.getPositionState({
        id: tkPositionId(marketId),
        clientOrderIndex: Number(clientOrderIndex)
    });

/**
 * Whether the venue knows any of these orders: by an event for its client
 * index, or resting on the book, where a limit order may wait unheard-of.
 */
export const perpsOrdersKnown = async (
    deps: PerpsTradingReads,
    marketId: number,
    clientOrderIndexes: readonly bigint[]
): Promise<boolean> => {
    for (const index of clientOrderIndexes) {
        try {
            const state = await loadPositionState(deps, marketId, index);
            if (state.orders.length > 0) return true;
        } catch (e) {
            if (!(await toPerpsApiError(e)).isNotFound) throw e;
        }
    }
    const { openOrders } = await loadTradingScreen(deps, marketId);
    if (!openOrders) throw new Error('perps open orders are not readable');
    return openOrders.some(order => {
        const index = perpsWireIndex(order.clientOrderIndex);
        return index !== undefined && clientOrderIndexes.includes(index);
    });
};

export const loadOpenPositionDetail = async (
    deps: PerpsTradingReads,
    marketId: number
): Promise<OpenPositionDetail | undefined> => {
    try {
        return await deps.api.positions.getOpenPosition({ id: tkPositionId(marketId) });
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (error.isNotFound) return undefined;
        throw error;
    }
};

export const loadAccountSnapshot = async (
    deps: PerpsTradingReads
): Promise<PerpsAccountSnapshot> => {
    const portfolio = await deps.api.portfolio.getPortfolio();
    return PerpsBackendMapping.snapshot({
        availableBalance: portfolio.balance?.availableBalance ?? '0',
        collateral: portfolio.balance?.collateral,
        equity: portfolio.balance?.equity,
        positions: portfolio.positions
    });
};

/** The trigger orders the venue holds for a market; unset when neither the screen nor the position can say. */
export const restingTriggerOrders = async (
    deps: PerpsTradingReads,
    marketId: number,
    side: PerpsTradeSide
): Promise<PerpsTriggerOrderSummary[] | undefined> => {
    const screen = await loadTradingScreen(deps, marketId);
    if (PerpsBackendMapping.ordersReadable(screen)) {
        return PerpsBackendMapping.triggerOrders(screen.openOrders);
    }
    const detail = await loadOpenPositionDetail(deps, marketId);
    if (!detail || detail.autoCloseKnown !== true) return undefined;
    return PerpsBackendMapping.triggerOrdersFromAutoClose(detail.autoClose, side);
};
