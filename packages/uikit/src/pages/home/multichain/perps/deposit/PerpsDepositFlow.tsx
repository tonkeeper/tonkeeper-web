import { FC, useEffect, useMemo, useRef, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    perpsAmountClosedState,
    perpsCanReachMinimum,
    perpsDepositPaymentErrorType,
    perpsPaymentBackendCode,
    PerpsDepositSourceScreen
} from '@tonkeeper/core/dist/analytics/perps';
import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { NotEnoughBatteryBalanceError } from '@tonkeeper/core/dist/errors/NotEnoughBatteryBalanceError';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { isSameAssetId } from '@tonkeeper/core/dist/service/chainkit/multichainSwapService';
import { EvmFeeMethod, evmFeeKey } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessFees';
import { EvmGaslessError } from '@tonkeeper/core/dist/service/evm-gasless/evmGaslessRelayer';
import { MultichainWalletAsset } from '@tonkeeper/core/dist/service/multichainWalletService';
import { perpsRelayedMaxUnits } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositFeeMethod';
import { PerpsDepositRegistrationError } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositRegistrar';
import {
    PerpsConfirmedTerms,
    perpsRequoteDecision,
    perpsRequoteIsAcceptable
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositRequote';
import {
    PerpsDepositRequote,
    PerpsDepositReview,
    PerpsDepositServiceError
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositService';
import { runPerpsOneTapPayment } from '@tonkeeper/core/dist/service/perps/funding/perpsOneTapPayment';
import { PerpsKeyRegistration } from '@tonkeeper/core/dist/service/perps/funding/perpsKeyRegistration';
import {
    PERPS_GATEWAY_MINIMUM_USDC_UNITS,
    PERPS_USDC_DECIMALS
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import {
    fundingCoinDecimals,
    fundingCoinSymbol,
    parsePerpsFundingAssetId,
    PERPS_USDC_ETHEREUM_ASSET_ID
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { PerpsOperationError } from '@tonkeeper/core/dist/service/perps/funding/perpsOperationSender';
import { PerpsApiError } from '@tonkeeper/core/dist/service/perps/perpsApi';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { ConfirmActionResult } from '../../../../../components/shared/ConfirmActionResult';
import { useEvmFeeMethodView } from '../../../../../components/transfer/multichain/useEvmFeeMethodView';
import { SendFeeMethodSheet } from '../../../../../components/transfer/multichain/SendFeeMethodSheet';
import {
    useLeaveForAddFunds,
    useNativeAsset
} from '../../../../../components/transfer/multichain/SendConfirmShell';
import {
    PerpsBalanceRowState,
    perpsDollarPrice,
    perpsUsdValue,
    usePerpsAnalytics,
    usePerpsDepositAmountReports,
    usePerpsDepositClosedReport,
    usePerpsDepositFailedReport
} from '../../../../../hooks/analytics/perps';
import { useAppContext } from '../../../../../hooks/appContext';
import { useAppSdk } from '../../../../../hooks/appSdk';
import { useTranslation } from '../../../../../hooks/translation';
import { useDebouncedValue } from '../../../../../hooks/useDebouncedValue';
import { useIsOnline } from '../../../../../hooks/useIsOnline';
import { useUserFiat } from '../../../../../state/fiat';
import { useMultichainWalletAssets } from '../../../../../state/multichain/useMultichainWalletAssets';
import { usePerpsDepositFeeMethods } from '../../../../../state/perps/usePerpsDepositFeeMethods';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import {
    PerpsDepositQuoteState,
    PerpsTapSeed,
    usePayPerpsDeposit,
    usePerpsDepositKeyRegistration,
    usePerpsDepositMaxAmount,
    usePerpsDepositReview,
    usePerpsDepositReviewer,
    usePerpsDepositSources,
    usePerpsTapSeed
} from '../../../../../state/perps/usePerpsDeposit';
import { usePerpsRegionRestricted } from '../../../../../state/perps/usePerpsEnabled';
import { useLeaveForPerpsRegionSheet } from '../../../../../state/perps/perpsRegionSheet';
import { BatteryModal } from '../../battery/BatteryModal';
import { PerpsFeeMethodRow } from '../PerpsFeeMethodRow';
import { PerpsFundingDetailsSheet } from '../PerpsFundingDetailsSheet';
import { PerpsFundingFeeLine } from '../PerpsFundingForm';
import { PerpsUnknownFeeAlert } from '../PerpsUnknownFeeAlert';
import { PerpsPriceChangedAlert } from '../PerpsPriceChangedAlert';
import { PerpsDepositAsset } from './PerpsDepositAssetCell';
import { PerpsDepositAssetSheet } from './PerpsDepositAssetSheet';
import { PerpsDepositForm } from './PerpsDepositForm';
import { perpsDepositFeeText, perpsRelayedFeeText, withRequote } from './perpsDepositFee';
import { perpsDepositRefusalText } from './perpsDepositText';

const CLOSE_AFTER_DONE_MS = 1800;
const QUOTE_DEBOUNCE_MS = 400;
const MAX_REQUOTES_PER_TAP = 2;

type Translate = ReturnType<typeof useTranslation>['t'];

const depositAsset = (asset: MultichainWalletAsset): PerpsDepositAsset => ({
    assetId: asset.assetId,
    symbol: asset.symbol,
    decimals: asset.decimals,
    image: asset.image,
    balance: new BigNumber(asset.balance).shiftedBy(-asset.decimals),
    price: asset.price
});

const fiatValue = (asset: PerpsDepositAsset) =>
    asset.price ? asset.balance.multipliedBy(asset.price) : new BigNumber(0);

const DUST_VALUE = 0.01;

/**
 * A source worth offering: a balance above dust, as the native apps list
 * them. The gateway's USDC stays even when empty, so an empty wallet still
 * has a row that leads to Add funds; a balance without a price is not judged.
 */
const isListable = (asset: MultichainWalletAsset): boolean => {
    if (asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID) return true;
    const balance = new BigNumber(asset.balance).shiftedBy(-asset.decimals);
    if (!balance.gt(0)) return false;
    return !asset.price || balance.times(asset.price).gt(DUST_VALUE);
};

const usdOfUnits = (units: bigint) =>
    new BigNumber(units.toString()).shiftedBy(-PERPS_USDC_DECIMALS);

const ONE_CENT_UNITS = 10n ** BigInt(PERPS_USDC_DECIMALS - 2);

const creditReadsSame = (shown: bigint, next: bigint): boolean =>
    shown - next < ONE_CENT_UNITS &&
    formatPerpsUsd(usdOfUnits(shown)) === formatPerpsUsd(usdOfUnits(next));

const isCancelled = (error: unknown) =>
    error instanceof UserCancelledError || (error as Error)?.message === 'Cancel auth request';

const paymentErrorText = (error: unknown, feeSymbol: string, t: Translate): string => {
    if (isCancelled(error)) return t('transaction_cancelled');
    if (error instanceof NotEnoughBatteryBalanceError) {
        return t('confirm_error_insufficient_battery_balance');
    }
    if (error instanceof EvmGaslessError && error.kind === 'repriced') {
        return t('send_fee_changed', { fee: error.reason });
    }
    const kind =
        error instanceof PerpsDepositServiceError ||
        error instanceof PerpsOperationError ||
        error instanceof PerpsDepositRegistrationError
            ? error.kind
            : undefined;
    if (kind === 'insufficientNetworkFee' || kind === 'insufficientFunds') {
        return t('multichain_swap_insufficient_fee_token', { symbol: feeSymbol });
    }
    if (
        kind === 'accountCreationPending' ||
        (error instanceof PerpsApiError && error.isAccountCreationPending)
    ) {
        return t('perps_deposit_account_creation_pending');
    }
    return t('perps_form_deposit_send_failed');
};

/** A quote on screen, or one that replaced it and waits for its own tap. */
interface Candidate {
    /** The review the payment is bound to. */
    review: PerpsDepositReview;
    /** The quote that replaced the review's own, when the payment answered with one. */
    requote?: PerpsDepositRequote;
}

/** What a payment carries besides the quote: the tap's seed, the trading key and the user's agreement to an unpriced fee. */
interface PayContext {
    seed: PerpsTapSeed;
    registration?: PerpsKeyRegistration;
    feeAccepted: boolean;
}

const shownOf = ({ review, requote }: Candidate) =>
    requote ? withRequote(review, requote) : review;

const termsOf = (review: PerpsDepositReview): PerpsConfirmedTerms => ({
    route: review.quote.route,
    provider: review.quote.provider,
    sourceAssetId: review.quote.sourceAsset.raw,
    sourceAmountUnits: review.quote.sourceAmountUnits,
    creditedUnits: review.creditedUnits,
    networkFeeUnits: review.networkFeeUnits
});

/**
 * Whether a new quote may not be paid unseen: another route or provider, or
 * a network fee above the one shown. An unknown fee passes only when the shown one
 * was unknown too and the user accepted that. The credit is left out: a
 * lower one is asked about as a price change.
 */
const costsMore = (
    shown: PerpsDepositReview,
    next: PerpsDepositReview,
    feeAccepted: boolean
): boolean =>
    !perpsRequoteIsAcceptable(
        termsOf(shown),
        { ...termsOf(next), creditedUnits: shown.creditedUnits },
        feeAccepted && shown.feeUnknownUntilApproved && next.feeUnknownUntilApproved
    );

/**
 * Deposit to the perps account on one screen: the amount, the asset to pay
 * with and the quote it gets. Tapping Deposit pays the quote on screen; a
 * quote that lapsed or was refused is asked for again and paid in the same
 * tap, unless the new one credits less or needs a top-up. The assets are the
 * ones the backend lists for a deposit that the wallet holds above dust, the
 * largest holding first.
 */
export const PerpsDepositFlow: FC<{
    isOpen: boolean;
    onClose: () => void;
    /** Where the flow was opened from. */
    source: PerpsDepositSourceScreen;
    /** The order form's balance row the user left for the top-up. */
    balanceRowState?: PerpsBalanceRowState;
}> = ({ isOpen, onClose, source, balanceRowState }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const { fiat: fiatCode } = useAppContext();
    const online = useIsOnline();
    const { data } = useMultichainWalletAssets();
    const { data: perpsAccount } = usePerpsAccount();
    const depositSources = usePerpsDepositSources();
    const assets = useMemo(() => {
        const walletAssets = data?.assets ?? [];
        // The wallet's own rows stand in when the listing failed.
        const listed = (depositSources.assets ?? walletAssets).filter(isListable);
        // The gateway takes USDC on Ethereum directly, so it is offered even when the listing leaves it out.
        const gatewayUsdc = listed.some(
            asset => asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID
        )
            ? undefined
            : walletAssets.find(
                  asset => asset.assetId.toLowerCase() === PERPS_USDC_ETHEREUM_ASSET_ID
              );
        return [...(gatewayUsdc ? [gatewayUsdc] : []), ...listed]
            .filter(asset => parsePerpsFundingAssetId(asset.assetId) !== undefined)
            .map(depositAsset)
            .sort((a, b) => fiatValue(b).comparedTo(fiatValue(a)));
    }, [data?.assets, depositSources.assets]);
    const [selectedId, setSelectedId] = useState<string>();
    const [choosing, setChoosing] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [amount, setAmount] = useState(() => new BigNumber(0));
    const [maxed, setMaxed] = useState(false);
    const maxMethodRef = useRef<{ assetId: string; method: EvmFeeMethod | undefined }>();
    const [authoriseRequest, setAuthoriseRequest] = useState(0);
    const [registration, setRegistration] = useState<PerpsKeyRegistration>();
    const [sending, setSending] = useState(false);
    const sendingRef = useRef(false);
    const [payError, setPayError] = useState<string>();
    const [paid, setPaid] = useState(false);
    const [replaced, setReplaced] = useState<{ supersedes: PerpsDepositReview; next: Candidate }>();
    const [payRegionRefused, setPayRegionRefused] = useState(false);
    const [askingFee, setAskingFee] = useState(false);
    const [feeSheetOpen, setFeeSheetOpen] = useState(false);
    const [batteryOpen, setBatteryOpen] = useState(false);
    const [priceChange, setPriceChange] = useState<{ next: Candidate; shown: bigint }>();
    const keyRegistration = usePerpsDepositKeyRegistration();
    const startTapSeed = usePerpsTapSeed();
    const leaveForAddFunds = useLeaveForAddFunds(onClose);

    const asset = depositSources.isLoading
        ? undefined
        : assets.find(a => a.assetId === selectedId) ?? assets[0];
    // Without an asset the hooks below read a placeholder and stay idle.
    const idleAsset: PerpsDepositAsset = asset ?? {
        assetId: PERPS_USDC_ETHEREUM_ASSET_ID,
        symbol: '',
        decimals: PERPS_USDC_DECIMALS,
        balance: new BigNumber(0)
    };
    const quotable = asset !== undefined && amount.gt(0) && amount.lte(asset.balance);
    const typedKey = quotable ? amount.toFixed() : '0';
    const settledKey = useDebouncedValue(typedKey, QUOTE_DEBOUNCE_MS);
    const quoteAmount = new BigNumber(settledKey);
    const reviewState = usePerpsDepositReview(
        idleAsset,
        quoteAmount,
        sending,
        registration,
        !quotable || !online
    );
    const reviewer = usePerpsDepositReviewer(idleAsset);
    const pay = usePayPerpsDeposit(idleAsset);
    const coinMaxAmount = usePerpsDepositMaxAmount(asset);
    const regionRestricted = usePerpsRegionRestricted();
    const fiat = useUserFiat();
    const dollarPrice = perpsDollarPrice(fiat, assets);
    const analytics = usePerpsAnalytics();

    const hookReview = reviewState.kind === 'ready' ? reviewState.review : undefined;
    const candidate: Candidate | undefined =
        replaced && replaced.supersedes === hookReview
            ? replaced.next
            : hookReview
            ? { review: hookReview }
            : undefined;
    const review = candidate && shownOf(candidate);
    const network = review?.quote.sourceAsset.network ?? '';
    const feeCoin = useNativeAsset(network);
    const coinSymbol = network ? fundingCoinSymbol(network) : idleAsset.symbol;
    // The chain's coin pays the fee, and the amount too when it is the
    // source: a payment the balance does not cover would be signed and then
    // fail on chain.
    const coinCoversFee = (target: PerpsDepositReview, feeUnits: bigint | undefined): boolean => {
        if (feeUnits === undefined) return true;
        const spendsCoin = target.quote.sourceAsset.tokenAddress === undefined;
        const required = feeUnits + (spendsCoin ? target.quote.sourceAmountUnits : 0n);
        return new BigNumber(feeCoin?.balance ?? 0).gte(required.toString());
    };
    const coinMethod: EvmFeeMethod | undefined = review && {
        kind: 'coin',
        symbol: coinSymbol,
        decimals: fundingCoinDecimals(review.quote.sourceAsset.network),
        fee: review.networkFeeUnits ?? 0n,
        available: review.networkFeeUnits !== undefined || review.feeUnknownUntilApproved,
        insufficient: !coinCoversFee(review, review.networkFeeUnits)
    };
    const feeMethods = usePerpsDepositFeeMethods({
        review,
        assetId: idleAsset.assetId,
        // On MAX the amount follows the fee method, so the token has to cover
        // the fee and leave at least one unit to send.
        sourceUnits: maxed
            ? 1n
            : BigInt(
                  quoteAmount
                      .shiftedBy(idleAsset.decimals)
                      .integerValue(BigNumber.ROUND_DOWN)
                      .toFixed(0)
              ),
        coin: coinMethod,
        firstDeposit: keyRegistration.needed || review?.registering !== undefined,
        enabled: online,
        authoriseRequest
    });
    const feeView = useEvmFeeMethodView(network);
    const relayedSelected =
        feeMethods.selected && feeMethods.selected.kind !== 'coin'
            ? feeMethods.selected
            : undefined;
    // MAX itself changes the amount, and the new one has no quote at first, or
    // is refused. Until a quote names a method again, MAX keeps the last one.
    if (review && !feeMethods.pending) {
        maxMethodRef.current = { assetId: idleAsset.assetId, method: relayedSelected };
    }
    const maxMethod =
        maxMethodRef.current?.assetId === idleAsset.assetId
            ? maxMethodRef.current.method
            : undefined;
    const maxAmount = (() => {
        if (!maxMethod || !asset) return coinMaxAmount;
        const units = perpsRelayedMaxUnits({
            balanceUnits: BigInt(
                asset.balance
                    .shiftedBy(asset.decimals)
                    .integerValue(BigNumber.ROUND_DOWN)
                    .toFixed(0)
            ),
            method: maxMethod,
            paysInSentToken:
                !!maxMethod.walletAssetId && isSameAssetId(maxMethod.walletAssetId, asset.assetId)
        });
        return new BigNumber(units.toString()).shiftedBy(-asset.decimals);
    })();
    const feeSymbol = relayedSelected ? relayedSelected.symbol : coinSymbol;
    const settling = typedKey !== settledKey;
    const quote: PerpsDepositQuoteState = !quotable
        ? { kind: 'idle' }
        : settling || (reviewState.kind === 'loading' && online)
        ? { kind: 'loading' }
        : reviewState.kind === 'refused'
        ? { kind: 'refused', refusal: reviewState.refusal }
        : review
        ? { kind: 'ready', quote: review.quote }
        : { kind: 'loading' };

    const reports = usePerpsDepositAmountReports({
        assets,
        listing: depositSources.isFetching
            ? 'loading'
            : depositSources.assets && !depositSources.isError
            ? 'loaded'
            : 'failed',
        asset,
        amount,
        quote,
        source,
        balanceRowState,
        spendable: maxAmount
    });
    const spendableUsd = asset && maxAmount && perpsUsdValue(maxAmount, asset.price, dollarPrice);
    /** The least dollars each source was refused below; the gateway's own is known from the start. */
    const minimumUsd = useRef<Record<string, string>>({
        [PERPS_USDC_ETHEREUM_ASSET_ID]: usdOfUnits(PERPS_GATEWAY_MINIMUM_USDC_UNITS).toFixed()
    });
    if (asset && quote.kind === 'refused' && quote.refusal.kind === 'belowMinimum') {
        minimumUsd.current[asset.assetId.toLowerCase()] = quote.refusal.usd;
    }
    const reportClosed = usePerpsDepositClosedReport('amount', asset?.assetId ?? '');
    useLeaveForPerpsRegionSheet(
        regionRestricted
            ? { source: 'config', flow: 'deposit' }
            : payRegionRefused
            ? { source: 'backend', flow: 'deposit' }
            : quote.kind === 'refused' && quote.refusal.kind === 'regionRestricted'
            ? { source: 'backend', flow: 'deposit' }
            : undefined,
        onClose
    );

    // Battery or a token is checked by the relayer, which refuses a fee it
    // cannot take.
    const coversFee = (target: PerpsDepositReview, feeUnits: bigint | undefined): boolean =>
        relayedSelected !== undefined || coinCoversFee(target, feeUnits);
    const feeShortage =
        review !== undefined &&
        (relayedSelected
            ? relayedSelected.insufficient
            : !coinCoversFee(review, review.networkFeeUnits));
    const feeUnknown =
        review !== undefined && review.networkFeeUnits === undefined && !relayedSelected;
    const feeBlocked = feeUnknown && !review.feeUnknownUntilApproved;
    const coinMissing = new BigNumber(feeCoin?.balance ?? 0).lte(0);
    usePerpsDepositFailedReport(
        'amount',
        feeShortage && !feeMethods.pending ? 'insufficient_network_fee' : undefined,
        {
            feeOffers: feeMethods.offers,
            assetId: idleAsset.assetId,
            spendableUsd,
            amountUsd: perpsUsdValue(amount, idleAsset.price, dollarPrice ?? new BigNumber(NaN))
        }
    );

    useEffect(() => {
        if (!paid) return undefined;
        const handle = window.setTimeout(onClose, CLOSE_AFTER_DONE_MS);
        return () => window.clearTimeout(handle);
        // The flow closes once; `onClose` is the caller's own and need not be stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paid]);

    if (!asset) return null;

    const amountError = (typed: BigNumber) => {
        if (typed.gt(asset.balance)) return t('perps_form_insufficient_balance');
        return quote.kind === 'refused' ? perpsDepositRefusalText(quote.refusal, t) : undefined;
    };

    const closeUnpaid = () => {
        if (sendingRef.current) return;
        if (paid) {
            onClose();
            return;
        }
        void reportClosed(
            perpsAmountClosedState(
                amount.gt(0),
                amountError(amount) !== undefined,
                quote.kind === 'ready'
            ),
            perpsCanReachMinimum(
                spendableUsd,
                asset && minimumUsd.current[asset.assetId.toLowerCase()]
            )
        );
        onClose();
    };

    const finish = (outcomeId: string) => {
        void analytics.depositConfirmed(source, asset.assetId, outcomeId);
        sdk.hapticNotification('success');
        setPaid(true);
    };

    const fail = (error: unknown) => {
        sdk.hapticNotification('error');
        const errorType = perpsDepositPaymentErrorType(error);
        if (errorType) {
            void analytics.depositFailed('confirm', errorType, {
                assetId: asset.assetId,
                backendCode: perpsPaymentBackendCode(error),
                feeOffers: feeMethods.offers
            });
        }
        setPayError(paymentErrorText(error, feeSymbol, t));
    };

    const quoteFailed = (error: unknown) => {
        sdk.hapticNotification('error');
        if (error instanceof PerpsApiError && error.code === 'region_restricted') {
            setPayRegionRefused(true);
            return;
        }
        setPayError(t('perps_form_no_quote'));
    };

    /**
     * Pays `target`. A quote that lapsed or was refused is replaced by a new
     * one, and that one is paid at once when it is no worse than what the
     * user was shown; otherwise it is put on screen and waits for a tap.
     */
    const payCandidate = async (
        target: Candidate,
        baseline: PerpsDepositReview,
        supersedes: PerpsDepositReview,
        context: PayContext
    ): Promise<void> => {
        const result = await runPerpsOneTapPayment<Candidate, { operationId: string }>({
            target,
            shownCreditUnits: baseline.creditedUnits,
            feeAccepted: context.feeAccepted,
            maxRequotes: MAX_REQUOTES_PER_TAP,
            pay: current =>
                pay.mutateAsync({
                    review: current.review,
                    seed: context.seed,
                    acceptUnknownFee: context.feeAccepted && current.review.feeUnknownUntilApproved,
                    shownRequote: current.requote?.quote,
                    relayedFee: relayedSelected,
                    validateNetworkFee: feeUnits => {
                        if (!coversFee(shownOf(current), feeUnits)) {
                            throw new PerpsDepositServiceError('insufficientNetworkFee');
                        }
                    }
                }),
            errorKind: e =>
                e instanceof PerpsDepositServiceError || e instanceof PerpsOperationError
                    ? e.kind
                    : undefined,
            requotedFrom: (e, current) =>
                e instanceof PerpsDepositServiceError && e.requote
                    ? { review: current.review, requote: e.requote }
                    : undefined,
            fetchFresh: async () => ({ review: await reviewer(amount, context.registration) }),
            creditedUnits: next => shownOf(next).creditedUnits,
            needsTopUp: next => {
                const nextShown = shownOf(next);
                return !coversFee(nextShown, nextShown.networkFeeUnits);
            },
            feeUnknown: next => shownOf(next).feeUnknownUntilApproved,
            costsMore: next => costsMore(baseline, shownOf(next), context.feeAccepted),
            readsSame: next => creditReadsSame(baseline.creditedUnits, shownOf(next).creditedUnits)
        });
        switch (result.kind) {
            case 'paid':
                finish(result.outcome.operationId);
                return;
            case 'askPriceChanged':
                setPriceChange({ next: result.next, shown: baseline.creditedUnits });
                return;
            case 'waitForTap':
                setReplaced({ supersedes, next: result.next });
                return;
            case 'quoteFailed':
                quoteFailed(result.error);
                return;
            case 'failed':
                if (
                    result.error instanceof PerpsApiError &&
                    result.error.code === 'region_restricted'
                ) {
                    setPayRegionRefused(true);
                    return;
                }
                fail(result.error);
        }
    };

    const tap = async (typed: BigNumber, feeAccepted = false) => {
        if (!candidate || sendingRef.current) return;
        if (feeMethods.selected?.kind === 'battery' && feeMethods.batteryNeedsAuth) {
            setAuthoriseRequest(n => n + 1);
            return;
        }
        if (!feeAccepted && shownOf(candidate).feeUnknownUntilApproved) {
            setAskingFee(true);
            return;
        }
        sendingRef.current = true;
        setSending(true);
        setPayError(undefined);
        setPriceChange(undefined);
        const baseline = shownOf(candidate);
        void reports.continueClicked(asset, typed);
        const seed = startTapSeed();
        try {
            let target = candidate;
            const context: PayContext = { seed, registration, feeAccepted };
            // A first deposit registers the trading key, so the quote has to name it.
            if (keyRegistration.needed && !registration) {
                let registered: PerpsKeyRegistration;
                try {
                    registered = await keyRegistration.ensure(seed);
                } catch {
                    return;
                }
                setRegistration(registered);
                context.registration = registered;
                let fresh: PerpsDepositReview;
                try {
                    fresh = await reviewer(typed, registered);
                } catch (refused) {
                    quoteFailed(refused);
                    return;
                }
                target = { review: fresh };
                const next = shownOf(target);
                const decision = perpsRequoteDecision({
                    shownCreditUnits: baseline.creditedUnits,
                    nextCreditUnits: next.creditedUnits,
                    feeMethodChanged: false,
                    needsTopUp: !coversFee(next, next.networkFeeUnits),
                    costsMore: costsMore(baseline, next, feeAccepted),
                    readsSame: creditReadsSame(baseline.creditedUnits, next.creditedUnits)
                });
                if (decision === 'askPriceChanged') {
                    setPriceChange({ next: target, shown: baseline.creditedUnits });
                    return;
                }
                if (decision === 'waitForTap' || (!feeAccepted && next.feeUnknownUntilApproved)) {
                    setReplaced({ supersedes: candidate.review, next: target });
                    return;
                }
            }
            await payCandidate(target, baseline, candidate.review, context);
        } finally {
            seed.close();
            sendingRef.current = false;
            setSending(false);
        }
    };

    const acceptPriceChange = async () => {
        if (!priceChange || !candidate || sendingRef.current) return;
        const { next } = priceChange;
        setPriceChange(undefined);
        if (shownOf(next).feeUnknownUntilApproved) {
            setReplaced({ supersedes: candidate.review, next });
            return;
        }
        sendingRef.current = true;
        setSending(true);
        const seed = startTapSeed();
        try {
            await payCandidate(next, shownOf(next), candidate.review, {
                seed,
                registration,
                feeAccepted: false
            });
        } finally {
            seed.close();
            sendingRef.current = false;
            setSending(false);
        }
    };

    const dollars = (units: bigint) => formatPerpsUsd(usdOfUnits(units));
    const relayedFeeAmount = relayedSelected ? feeView.partsOf(relayedSelected).amount : undefined;
    const feeText =
        review &&
        (relayedFeeAmount
            ? perpsRelayedFeeText(review, relayedFeeAmount, t)
            : perpsDepositFeeText(
                  review,
                  fiatCode === FiatCurrencies.USD ? feeCoin?.price : undefined,
                  t
              ));
    const credited = review ? usdOfUnits(review.creditedUnits) : undefined;
    const rate =
        credited && quoteAmount.gt(0)
            ? `1 ${asset.symbol} ≈ ${formatPerpsUsd(credited.div(quoteAmount))}`
            : undefined;

    const noQuoteText = t('perps_form_no_quote');
    const fee: PerpsFundingFeeLine = !online
        ? { kind: 'message', text: t('perps_error_offline'), tone: 'error' }
        : quote.kind === 'loading' || (quote.kind === 'ready' && feeMethods.pending)
        ? { kind: 'loading' }
        : quote.kind === 'refused' && perpsDepositRefusalText(quote.refusal, t) === undefined
        ? { kind: 'message', text: noQuoteText, tone: 'error' }
        : feeBlocked
        ? {
              kind: 'message',
              text: coinMissing
                  ? t('multichain_swap_insufficient_fee_token', { symbol: coinSymbol })
                  : noQuoteText,
              tone: 'error'
          }
        : feeShortage
        ? {
              kind: 'message',
              text: relayedSelected
                  ? t('send_screen_steps_amount_insufficient_balance')
                  : t('multichain_swap_insufficient_fee_token', { symbol: feeSymbol }),
              tone: 'error'
          }
        : feeUnknown
        ? { kind: 'message', text: t('perps_deposit_fee_unknown_warning') }
        : feeText && quote.kind === 'ready'
        ? {
              kind: 'ready',
              text: t('perps_form_fee_approx', { fee: feeText.value.replace(/^≈ /, '') })
          }
        : { kind: 'hidden' };

    const feeOptions = feeMethods.methods.map(method => {
        const unavailableCoin = method.kind === 'coin' && !method.available;
        const parts = feeView.partsOf(method);
        const topUp = method.insufficient || unavailableCoin ? feeView.topUpOf(method) : undefined;
        return {
            key: evmFeeKey(method),
            icon: feeView.iconOf(method),
            title: feeView.titleOf(method),
            subtitle: unavailableCoin
                ? t('send_fee_unavailable')
                : parts.fiatText
                ? `≈ ${parts.fiatText} (${parts.amount})`
                : `≈ ${parts.amount}`,
            disabled: method.insufficient || !method.available,
            action:
                topUp === 'battery'
                    ? {
                          label: t('battery_recharge_by_crypto_title'),
                          onClick: () => setBatteryOpen(true)
                      }
                    : topUp
                    ? {
                          label: t('wallet_add_funds'),
                          onClick: () => leaveForAddFunds(topUp.assetId)
                      }
                    : undefined
        };
    });
    const canPickFee = feeMethods.methods.length > 1 || !!feeMethods.selected?.insufficient;

    const payable =
        online &&
        quote.kind === 'ready' &&
        !sending &&
        !feeMethods.pending &&
        !feeShortage &&
        !feeBlocked &&
        candidate !== undefined;

    return (
        <>
            <PerpsDepositForm
                key={asset.assetId}
                isOpen={isOpen}
                onClose={closeUnpaid}
                asset={asset}
                maxAmount={maxAmount}
                amountError={amountError}
                onAmountChange={(next, isMax) => {
                    setAmount(next);
                    setMaxed(isMax);
                    setPayError(undefined);
                    setReplaced(undefined);
                }}
                onChooseAsset={() => setChoosing(true)}
                onAddFunds={() => leaveForAddFunds(asset.assetId)}
                toAmount={credited && `≈ ${formatPerpsUsd(credited)}`}
                rate={rate}
                perpsBalance={formatPerpsUsd(perpsAvailableBalance(perpsAccount) ?? 0)}
                fee={fee}
                onFeeClick={() => setDetailsOpen(true)}
                feeMethod={
                    canPickFee && feeMethods.selected ? (
                        <PerpsFeeMethodRow
                            title={feeView.titleOf(feeMethods.selected)}
                            disabled={sending}
                            onClick={() => {
                                feeMethods.refetch();
                                setAuthoriseRequest(n => n + 1);
                                setFeeSheetOpen(true);
                            }}
                        />
                    ) : undefined
                }
                payable={payable}
                sending={sending}
                sendError={payError}
                done={
                    paid ? <ConfirmActionResult variant="done" label={t('send_done')} /> : undefined
                }
                onDeposit={typed => void tap(typed)}
            />
            <PerpsDepositAssetSheet
                isOpen={isOpen && choosing}
                onClose={() => setChoosing(false)}
                assets={assets}
                selectedAssetId={asset.assetId}
                onSelect={next => {
                    setSelectedId(next.assetId);
                    setAmount(new BigNumber(0));
                    setMaxed(false);
                    setChoosing(false);
                }}
            />
            <SendFeeMethodSheet
                isOpen={isOpen && feeSheetOpen}
                onClose={() => setFeeSheetOpen(false)}
                options={feeOptions}
                selected={feeMethods.selectedKey}
                onSelect={key => {
                    feeMethods.select(key);
                    setPayError(undefined);
                    setReplaced(undefined);
                }}
            />
            <BatteryModal
                isOpen={isOpen && batteryOpen}
                onClose={() => setBatteryOpen(false)}
                afterClose={feeMethods.refetch}
                from="wallet"
                layered
            />
            <PerpsFundingDetailsSheet
                isOpen={isOpen && detailsOpen && review !== undefined}
                onClose={() => setDetailsOpen(false)}
                title={t('perps_form_deposit_details')}
                rows={[
                    {
                        label: t('perps_deposit_to_account'),
                        value: credited ? `≈ ${formatPerpsUsd(credited)}` : '—'
                    },
                    {
                        label: t('perps_deposit_fees'),
                        value: feeText?.value ?? '—',
                        sub: feeText?.sub,
                        hint: feeText?.hint
                    },
                    {
                        label: t('perps_funding_arrival_time'),
                        value:
                            review?.estimatedDurationSeconds === undefined
                                ? '—'
                                : t('perps_deposit_up_to_minutes', {
                                      minutes: Math.max(
                                          1,
                                          Math.ceil(review.estimatedDurationSeconds / 60)
                                      )
                                  })
                    }
                ]}
                notes={[
                    ...(review?.createsAccount ? [t('perps_funding_account_activation_note')] : []),
                    t('perps_deposit_arrival_hint')
                ]}
                action={{
                    label: t('perps_deposit'),
                    disabled: !payable,
                    onClick: () => {
                        setDetailsOpen(false);
                        void tap(amount);
                    }
                }}
            />
            <PerpsUnknownFeeAlert
                isOpen={isOpen && askingFee}
                onAccept={() => {
                    setAskingFee(false);
                    void tap(amount, true);
                }}
                onClose={() => setAskingFee(false)}
            />
            <PerpsPriceChangedAlert
                isOpen={isOpen && priceChange !== undefined}
                kind="deposit"
                next={priceChange ? dollars(shownOf(priceChange.next).creditedUnits) : ''}
                shown={priceChange ? dollars(priceChange.shown) : ''}
                onAccept={() => void acceptPriceChange()}
                onClose={() => setPriceChange(undefined)}
            />
        </>
    );
};
