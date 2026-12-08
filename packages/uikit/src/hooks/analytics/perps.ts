import { useEffect, useMemo, useRef } from 'react';
import BigNumber from 'bignumber.js';

import { normalizeAnalyticsAssetId } from '@tonkeeper/core/dist/analytics/asset-id';
import {
    balanceBucketOf,
    PerpsDepositErrorType,
    PerpsDepositFailedScreen,
    perpsDepositRefusalErrorType,
    PerpsDepositSourceScreen,
    PerpsEntryPoint
} from '@tonkeeper/core/dist/analytics/perps';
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

export const usePerpsAnalytics = () => {
    const track = useAnalyticsTrack();

    return useMemo(
        () => ({
            sectionOpened: (entry: PerpsEntryPoint, access: 'available' | 'restricted') =>
                track({ eventName: 'perps_section_opened', entry_point: entry, access }),
            depositStarted: (eligibleAssetsCount: number | undefined) =>
                track({
                    eventName: 'perps_deposit_started',
                    wallet_mode: 'multi',
                    eligible_assets_count: eligibleAssetsCount
                }),
            depositContinueClicked: (assetId: string, usd: BigNumber | undefined) =>
                track({
                    eventName: 'perps_deposit_continue_clicked',
                    asset: normalizeAnalyticsAssetId(assetId),
                    amount_bucket: usd && balanceBucketOf(usd.toNumber())
                }),
            depositFailed: (screen: PerpsDepositFailedScreen, errorType: PerpsDepositErrorType) =>
                track({ eventName: 'perps_deposit_failed', screen, error_type: errorType }),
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
            tradingDataError: (marketId: number) =>
                track({
                    eventName: 'perps_trading_data_error',
                    asset: perpsMarketAssetId(marketId)
                })
        }),
        [track]
    );
};

/** Sends `perps_trading_data_error` each time the market page switches to its load error. */
export const usePerpsTradingDataErrorReport = (marketId: number, shown: boolean) => {
    const analytics = usePerpsAnalytics();
    useEffect(() => {
        if (shown) void analytics.tradingDataError(marketId);
    }, [shown, marketId, analytics]);
};

/** Sends `perps_deposit_failed` each time the error a screen shows turns into another one. */
export const usePerpsDepositFailedReport = (
    screen: PerpsDepositFailedScreen,
    errorType: PerpsDepositErrorType | undefined
) => {
    const analytics = usePerpsAnalytics();
    useEffect(() => {
        if (errorType) void analytics.depositFailed(screen, errorType);
    }, [screen, errorType, analytics]);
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
}) => {
    const { assets, listing, asset, amount, quote } = args;
    const analytics = usePerpsAnalytics();
    const fiat = useUserFiat();
    const dollarPrice = new BigNumber(
        fiat === FiatCurrencies.USD
            ? 1
            : assets.find(item => item.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID)
                  ?.price ?? NaN
    );
    const hasDollar = dollarPrice.gt(0);
    const usdOf = (item: PerpsDepositReportAsset, units: BigNumber) => {
        const price = new BigNumber(item.price ?? NaN);
        return hasDollar && price.gt(0) ? units.multipliedBy(price).div(dollarPrice) : undefined;
    };

    const started = useRef(false);
    const sendStarted = (count: number | undefined) => {
        if (started.current) return;
        started.current = true;
        void analytics.depositStarted(count);
    };
    const eligible =
        listing === 'loaded' && hasDollar
            ? assets.filter(item => usdOf(item, item.balance)?.gte(MIN_DEPOSIT_USD)).length
            : undefined;
    useEffect(() => {
        if (listing !== 'loading') sendStarted(eligible);
        // Sent once per opening, with what was known at the first chance.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listing]);
    const closeRef = useRef(sendStarted);
    closeRef.current = sendStarted;
    useEffect(() => () => closeRef.current(undefined), []);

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
        void analytics.depositFailed('amount', errorType);
    }, [failure, errorType, analytics]);

    return {
        continueClicked: (item: PerpsDepositReportAsset, units: BigNumber) =>
            analytics.depositContinueClicked(item.assetId, usdOf(item, units))
    };
};
