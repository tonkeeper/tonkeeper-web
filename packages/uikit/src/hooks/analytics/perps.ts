import { useEffect, useMemo, useRef } from 'react';
import BigNumber from 'bignumber.js';

import { normalizeAnalyticsAssetId } from '@tonkeeper/core/dist/analytics/asset-id';
import {
    balanceBucketOf,
    PerpsDepositErrorType,
    PerpsDepositFailedScreen,
    perpsDepositFailureFields,
    PerpsDepositClosedState,
    PerpsDepositFailureContext,
    perpsDepositRefusalErrorType,
    PerpsDepositSourceScreen,
    PerpsEntryPoint
} from '@tonkeeper/core/dist/analytics/perps';
import type { AnalyticsEvent } from '@tonkeeper/core/dist/analytics/events';
import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { PERPS_USDC_ETHEREUM_ASSET_ID } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { perpsMarketAssetId } from '@tonkeeper/core/dist/service/perps/perpsMarkets';
import {
    hasSentSteps,
    positionOrderRef
} from '@tonkeeper/core/dist/service/perps/trading/perpsPendingModels';
import { PerpsSubmitResult } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingSubmit';

import { useDebouncedValue } from '../useDebouncedValue';
import { useUserFiat } from '../../state/fiat';
import { PerpsDepositQuoteState } from '../../state/perps/usePerpsDeposit';
import { useAnalyticsTrack } from './index';

type PerpsEvent<Name extends string> = Extract<AnalyticsEvent, { eventName: Name }>;
export type PerpsMarketFrom = PerpsEvent<'perps_market_opened'>['from'];
export type PerpsTradingDataErrorScreen = NonNullable<
    PerpsEvent<'perps_trading_data_error'>['screen']
>;
export type { PerpsDepositClosedState, PerpsDepositFailureContext };
export type PerpsBalanceRowState = NonNullable<
    PerpsEvent<'perps_deposit_started'>['balance_row_state']
>;

/** What one more screen of the Perps section learns about the wallet's Perps funds. */
export interface PerpsSectionFacts {
    hasPerpsBalance?: boolean;
    balanceBucket?: ReturnType<typeof balanceBucketOf>;
}

/** The price of one US dollar in the user's fiat, read off the USDC row; NaN when unknown. */
export const perpsDollarPrice = (
    fiat: FiatCurrencies,
    assets: readonly { assetId: string; price?: BigNumber.Value }[]
): BigNumber =>
    new BigNumber(
        fiat === FiatCurrencies.USD
            ? 1
            : assets.find(item => item.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID)
                  ?.price ?? NaN
    );

/** A holding in US dollars; undefined without a price for the asset or for the dollar. */
export const perpsUsdValue = (
    units: BigNumber,
    price: BigNumber.Value | undefined,
    dollarPrice: BigNumber
): BigNumber | undefined => {
    const assetPrice = new BigNumber(price ?? NaN);
    return dollarPrice.gt(0) && assetPrice.gt(0)
        ? units.multipliedBy(assetPrice).div(dollarPrice)
        : undefined;
};

export const usePerpsAnalytics = () => {
    const track = useAnalyticsTrack();

    return useMemo(
        () => ({
            sectionOpened: (
                entry: PerpsEntryPoint,
                access: 'available' | 'restricted',
                facts: PerpsSectionFacts
            ) =>
                track({
                    eventName: 'perps_section_opened',
                    entry_point: entry,
                    access,
                    has_perps_balance: facts.hasPerpsBalance,
                    balance_bucket: facts.balanceBucket
                }),
            marketOpened: (marketId: number, from: PerpsMarketFrom, entry?: PerpsEntryPoint) =>
                track({
                    eventName: 'perps_market_opened',
                    asset: perpsMarketAssetId(marketId),
                    from,
                    entry_point: from === 'entry' ? entry : undefined
                }),
            sideTapped: (
                marketId: number,
                side: 'long' | 'short',
                hasPerpsBalance: boolean | undefined,
                perpsBalanceUsd: BigNumber | undefined
            ) =>
                track({
                    eventName: 'perps_side_tapped',
                    side,
                    asset: perpsMarketAssetId(marketId),
                    has_perps_balance: hasPerpsBalance,
                    perps_balance_bucket:
                        perpsBalanceUsd && balanceBucketOf(perpsBalanceUsd.toNumber())
                }),
            depositClosed: (
                screen: PerpsDepositFailedScreen & ('amount' | 'confirm'),
                lastState: PerpsDepositClosedState,
                assetId: string,
                durationMs: number,
                canReachMinimum?: boolean
            ) =>
                track({
                    eventName: 'perps_deposit_closed',
                    screen,
                    last_state: lastState,
                    asset: normalizeAnalyticsAssetId(assetId),
                    duration_ms: Math.max(0, Math.round(durationMs)),
                    can_reach_minimum: canReachMinimum
                }),
            depositStarted: (
                eligibleAssetsCount: number | undefined,
                source: PerpsDepositSourceScreen,
                picked?: { assetId: string; balanceUsd?: BigNumber },
                balanceRowState?: PerpsBalanceRowState
            ) =>
                track({
                    eventName: 'perps_deposit_started',
                    wallet_mode: 'multi',
                    eligible_assets_count: eligibleAssetsCount,
                    source_screen: source,
                    asset: picked && normalizeAnalyticsAssetId(picked.assetId),
                    asset_balance_bucket:
                        picked?.balanceUsd && balanceBucketOf(picked.balanceUsd.toNumber()),
                    balance_row_state: balanceRowState
                }),
            depositContinueClicked: (assetId: string, usd: BigNumber | undefined) =>
                track({
                    eventName: 'perps_deposit_continue_clicked',
                    asset: normalizeAnalyticsAssetId(assetId),
                    amount_bucket: usd && balanceBucketOf(usd.toNumber())
                }),
            depositFailed: (
                screen: PerpsDepositFailedScreen,
                errorType: PerpsDepositErrorType,
                context: PerpsDepositFailureContext
            ) =>
                track({
                    eventName: 'perps_deposit_failed',
                    screen,
                    error_type: errorType,
                    ...perpsDepositFailureFields(errorType, context)
                }),
            depositConfirmed: (
                source: PerpsDepositSourceScreen,
                assetId: string,
                operationId: string
            ) =>
                track({
                    eventName: 'perps_deposit_confirmed',
                    source_screen: source,
                    asset: normalizeAnalyticsAssetId(assetId),
                    operation_id: operationId,
                    // A web deposit pays its network fee in the source chain's own coin only.
                    fee_asset: 'coin'
                }),
            /** Passes the result through; an open whose request went out is reported. */
            orderSent: (result: PerpsSubmitResult, leverage: number): PerpsSubmitResult => {
                if (result.kind === 'failed') return result;
                const { pending } = result;
                const order = positionOrderRef(pending);
                if (pending.payload.kind === 'open' && order && hasSentSteps(pending)) {
                    void track({
                        eventName: 'perps_order_submitted',
                        side: pending.side,
                        asset: perpsMarketAssetId(pending.marketId),
                        leverage,
                        order_type: pending.payload.limitPrice === undefined ? 'market' : 'limit',
                        client_order_index: Number(order.clientOrderIndex)
                    });
                }
                return result;
            },
            tradingDataError: (screen: PerpsTradingDataErrorScreen, marketId?: number) =>
                track({
                    eventName: 'perps_trading_data_error',
                    screen,
                    asset:
                        screen === 'market' && marketId !== undefined
                            ? perpsMarketAssetId(marketId)
                            : undefined
                })
        }),
        [track]
    );
};

/** Sends `perps_trading_data_error` each time the screen switches to its load error. */
export const usePerpsTradingDataErrorReport = (
    screen: PerpsTradingDataErrorScreen,
    shown: boolean,
    marketId?: number
) => {
    const analytics = usePerpsAnalytics();
    useEffect(() => {
        if (shown) void analytics.tradingDataError(screen, marketId);
    }, [shown, screen, marketId, analytics]);
};

/** Sends `perps_deposit_failed` each time the error a screen shows turns into another one. */
export const usePerpsDepositFailedReport = (
    screen: PerpsDepositFailedScreen,
    errorType: PerpsDepositErrorType | undefined,
    context: PerpsDepositFailureContext
) => {
    const analytics = usePerpsAnalytics();
    const contextRef = useRef(context);
    contextRef.current = context;
    useEffect(() => {
        if (errorType) void analytics.depositFailed(screen, errorType, contextRef.current);
    }, [screen, errorType, analytics]);
};

/**
 * Returns what a screen calls when the user leaves the top-up without paying:
 * it sends `perps_deposit_closed` with the time since the hook mounted, which
 * is the screen's opening. Nothing is sent once the payment went out.
 */
export const usePerpsDepositClosedReport = (screen: 'amount' | 'confirm', assetId: string) => {
    const analytics = usePerpsAnalytics();
    const openedAt = useRef(Date.now());
    return (lastState: PerpsDepositClosedState, canReachMinimum?: boolean) =>
        analytics.depositClosed(
            screen,
            lastState,
            assetId,
            Date.now() - openedAt.current,
            canReachMinimum
        );
};

/** Matches the pause after which the amount screen asks for a quote. */
const AMOUNT_SETTLE_MS = 400;
const MIN_DEPOSIT_USD = 1;

interface PerpsDepositReportAsset {
    assetId: string;
    balance: BigNumber;
    /** In the user's fiat. */
    price?: BigNumber.Value;
}

/**
 * The top-up screen's events: `perps_deposit_started` once per opening, as
 * soon as the listing is read (without a count when it failed, or when the
 * screen closes first); `perps_deposit_failed` once per refused amount the
 * typing stopped on; and `continueClicked` for the button under the amount.
 */
export const usePerpsDepositAmountReports = (args: {
    /** What the asset picker lists. */
    assets: readonly PerpsDepositReportAsset[];
    /** Whether the listing has been read for this opening, and whether that failed. */
    listing: 'loading' | 'loaded' | 'failed';
    asset: PerpsDepositReportAsset | undefined;
    amount: BigNumber;
    quote: PerpsDepositQuoteState;
    source: PerpsDepositSourceScreen;
    /** The order form's balance row the user left for the top-up. */
    balanceRowState?: PerpsBalanceRowState;
    /** What `asset` can pay: a network's coin without its fee reserve. */
    spendable: BigNumber | undefined;
}) => {
    const { assets, listing, asset, amount, quote, source, balanceRowState, spendable } = args;
    const analytics = usePerpsAnalytics();
    const fiat = useUserFiat();
    const dollarPrice = perpsDollarPrice(fiat, assets);
    const hasDollar = dollarPrice.gt(0);
    const usdOf = (item: PerpsDepositReportAsset, units: BigNumber) =>
        perpsUsdValue(units, item.price, dollarPrice);

    const started = useRef(false);
    const sendStarted = (count: number | undefined, picked?: PerpsDepositReportAsset) => {
        if (started.current) return;
        started.current = true;
        void analytics.depositStarted(
            count,
            source,
            picked && { assetId: picked.assetId, balanceUsd: usdOf(picked, picked.balance) },
            source === 'open_position' ? balanceRowState : undefined
        );
    };
    const eligible =
        listing === 'loaded' && hasDollar
            ? assets.filter(item => usdOf(item, item.balance)?.gte(MIN_DEPOSIT_USD)).length
            : undefined;
    useEffect(() => {
        if (listing !== 'loading') sendStarted(eligible, listing === 'loaded' ? asset : undefined);
        // Sent once per opening, with what was known at the first chance.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listing]);
    const closeRef = useRef(sendStarted);
    closeRef.current = sendStarted;
    useEffect(() => () => closeRef.current(undefined, undefined), []);

    const typed = amount.toFixed();
    const settled = useDebouncedValue(typed, AMOUNT_SETTLE_MS) === typed;
    const errorType =
        !asset || !settled || amount.lte(0)
            ? undefined
            : amount.gt(asset.balance)
            ? 'insufficient_balance'
            : quote.kind === 'refused'
            ? perpsDepositRefusalErrorType(quote.refusal)
            : undefined;
    const failure = errorType && `${asset?.assetId}:${typed}:${errorType}`;
    const lastFailure = useRef<string>();
    useEffect(() => {
        if (!failure || !errorType || failure === lastFailure.current) return;
        lastFailure.current = failure;
        if (!asset) return;
        void analytics.depositFailed('amount', errorType, {
            assetId: asset.assetId,
            refusal: quote.kind === 'refused' ? quote.refusal : undefined,
            spendableUsd: spendable && usdOf(asset, spendable),
            amountUsd: usdOf(asset, amount)
        });
        // The failure key names the asset, the amount and the error, and is all that decides a new report.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [failure, errorType, analytics]);

    return {
        continueClicked: (item: PerpsDepositReportAsset, units: BigNumber) =>
            analytics.depositContinueClicked(item.assetId, usdOf(item, units))
    };
};
