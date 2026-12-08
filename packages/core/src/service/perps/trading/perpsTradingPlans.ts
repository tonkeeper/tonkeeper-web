import type { PerpsScope, PerpsSigningKey } from '@tonkeeper/chainkit';
import { v4 as uuidv4 } from 'uuid';

import { chainkit } from '../../../chains/chainkitLoader';
import type { TradingScreen } from '../../../perpsApiGenerated';
import { PerpsMarketMath } from './perpsBackendMapping';
import { PerpsChainIntents } from './perpsChainIntents';
import type { PerpsOpenMarketIntent } from './perpsChainIntents';
import type { PerpsClientOrderIndexAllocator } from './perpsClientOrderIndices';
import { perpsSetsLeverage } from './perpsPlannerHost';
import type { PerpsPlannedTrade, PerpsPlannerHost } from './perpsPlannerHost';
import { PerpsPlannerMapping } from './perpsPlannerMapping';
import type { PerpsCloseIntent, PerpsMarketContext, PerpsSide } from './perpsPlannerModels';
import { PERPS_ENVIRONMENT } from './perpsPlannerRules';
import { PerpsTradingError } from './perpsTradingError';
import type { PerpsAutoClose, PerpsCloseReview, PerpsOpenOrderReview } from './perpsTradingModels';
import type { PerpsAccountSession } from './perpsTradingSubmit';

export interface PerpsTradingConfig {
    readonly defaultLeverage: number;
    readonly minLeverage: number;
    readonly maxSlippage: number;
    /**
     * A close is an IOC that has to fill: a bound too tight for the book cancels
     * with nothing filled and the position stays open, so it trades a wide bound
     * for a certain fill.
     */
    readonly closeMaxSlippage: number;
}

export const PERPS_TRADING_CONFIG: PerpsTradingConfig = {
    defaultLeverage: 20,
    minLeverage: 1,
    maxSlippage: 0.05,
    closeMaxSlippage: 0.05
};

export interface PerpsPlanDeps {
    readonly walletId: string;
    readonly host: PerpsPlannerHost;
    readonly allocator: PerpsClientOrderIndexAllocator;
    readonly config: PerpsTradingConfig;
    /** The trading key in hex; unset when this session has not derived it. */
    readonly tradingKeyHex: () => Promise<string | undefined>;
    readonly markPrice?: (marketId: number) => Promise<number | undefined>;
    readonly symbol?: (marketId: number) => Promise<string | undefined>;
}

export interface PerpsPlannedOpen {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsOpenOrderReview;
    /** The legs as the planner rounded them; unset when the open places none. */
    readonly autoClose?: PerpsAutoClose;
}

export interface PerpsPlannedClose {
    readonly operationId: string;
    readonly planned: PerpsPlannedTrade;
    readonly review: PerpsCloseReview;
    readonly side: PerpsSide;
    readonly baseAmount: bigint;
}

const lighterChainId = (): number => chainkit().Perpetual.Companion.lighterChainId;

export const perpsSigningKey = async (
    deps: PerpsPlanDeps,
    accountIndex: bigint
): Promise<PerpsSigningKey> => {
    const hex = await deps.tradingKeyHex();
    if (!hex) throw new PerpsTradingError('credentialsRevoked');
    return deps.host.signingKey(hex, accountIndex, lighterChainId());
};

const signingScope = async (
    deps: PerpsPlanDeps,
    session: PerpsAccountSession
): Promise<PerpsScope> => {
    const key = await perpsSigningKey(deps, session.accountIndex);
    return chainkit().PerpsScope.Companion.create(
        deps.walletId,
        PerpsPlannerMapping.venue,
        lighterChainId(),
        PERPS_ENVIRONMENT,
        session.accountIndex,
        `${session.accountIndex}/${session.apiKeyIndex}`,
        key.publicKeyHex
    );
};

const liveMark = (deps: PerpsPlanDeps, marketId: number): Promise<number | undefined> =>
    deps.markPrice?.(marketId).catch(() => undefined) ?? Promise.resolve(undefined);

/** The market as the account that will sign sees it. */
export const signingContext = async (
    deps: PerpsPlanDeps,
    session: PerpsAccountSession,
    marketId: number,
    openInitialMarginBps?: number,
    preRead?: Promise<TradingScreen>
): Promise<PerpsMarketContext> =>
    deps.host.context({
        walletId: deps.walletId,
        marketId: BigInt(marketId),
        scope: await signingScope(deps, session),
        environment: PERPS_ENVIRONMENT,
        liveMark: await liveMark(deps, marketId),
        openInitialMarginBps,
        preRead
    });

/** The same read under a scope that can review and never sign: it needs no key. */
export const reviewContext = async (
    deps: PerpsPlanDeps,
    marketId: number,
    openInitialMarginBps?: number
): Promise<PerpsMarketContext> =>
    deps.host.context({
        walletId: deps.walletId,
        marketId: BigInt(marketId),
        scope: chainkit().PerpsScope.Companion.review(
            deps.walletId,
            PerpsPlannerMapping.venue,
            lighterChainId(),
            PERPS_ENVIRONMENT,
            0n
        ),
        environment: PERPS_ENVIRONMENT,
        liveMark: await liveMark(deps, marketId),
        openInitialMarginBps
    });

export const resolvedSymbol = async (
    deps: PerpsPlanDeps,
    context: PerpsMarketContext,
    marketId: number
): Promise<string> =>
    context.symbol || (await deps.symbol?.(marketId).catch(() => undefined)) || '';

export const planOpen = async (
    deps: PerpsPlanDeps,
    intent: PerpsOpenMarketIntent,
    context: PerpsMarketContext,
    operationId: string = uuidv4()
): Promise<PerpsPlannedOpen> => {
    if (!((PerpsMarketMath.optionalDouble(intent.marginUsd) ?? 0) > 0)) {
        throw new PerpsTradingError('validation', 'amount is empty or invalid');
    }
    const chainIntent = PerpsChainIntents.open(
        intent,
        context,
        operationId,
        await PerpsChainIntents.clientOrderIndices(context, deps.allocator)
    );
    const planned = await deps.host.plan(chainIntent, context);
    const { review } = planned.plan;
    if (!(review instanceof chainkit().PerpsOpenReview)) {
        throw new PerpsTradingError('protocolFailure', 'unexpected open review');
    }
    return {
        operationId,
        planned,
        review: PerpsPlannerMapping.openReview({
            review,
            symbol: await resolvedSymbol(deps, context, intent.marketId),
            feePpm: PerpsPlannerMapping.displayedTakerFeePpm('open', context),
            setsIsolatedMargin: perpsSetsLeverage(planned)
        }),
        autoClose: PerpsPlannerMapping.autoClose(
            review.takeProfitTrigger,
            review.stopLossTrigger,
            review.scale.priceDecimals
        )
    };
};

/** Closes the whole position at the market. */
export const planClose = async (
    deps: PerpsPlanDeps,
    marketId: number,
    context: PerpsMarketContext,
    operationId: string = uuidv4()
): Promise<PerpsPlannedClose> => {
    const indices = await PerpsChainIntents.clientOrderIndices(context, deps.allocator);
    const present = PerpsChainIntents.requirePosition(context);
    const chainIntent: PerpsCloseIntent = {
        kind: 'Close',
        operationId,
        scope: context.scope,
        marketId: BigInt(marketId),
        positionId: present.positionId,
        side: present.side,
        positionBaseAmount: present.baseAmount,
        maxSlippagePpm: PerpsPlannerMapping.slippagePpm(deps.config.closeMaxSlippage),
        clientOrderIndex: indices.order
    };
    const planned = await deps.host.plan(chainIntent, context);
    const { review } = planned.plan;
    if (!(review instanceof chainkit().PerpsCloseReview)) {
        throw new PerpsTradingError('protocolFailure', 'unexpected close review');
    }
    return {
        operationId,
        planned,
        review: PerpsPlannerMapping.closeReview({
            review,
            symbol: await resolvedSymbol(deps, context, marketId),
            feePpm: PerpsPlannerMapping.displayedTakerFeePpm('close', context),
            leverage: context.leverage
        }),
        side: present.side,
        baseAmount: present.baseAmount
    };
};
