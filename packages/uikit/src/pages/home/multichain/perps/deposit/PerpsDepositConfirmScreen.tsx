import { FC, useEffect, useState } from 'react';
import BigNumber from 'bignumber.js';

import {
    perpsDepositPaymentErrorType,
    perpsDepositRefusalErrorType,
    perpsConfirmClosedState,
    perpsPaymentBackendCode,
    PerpsDepositSourceScreen
} from '@tonkeeper/core/dist/analytics/perps';
import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { UserCancelledError } from '@tonkeeper/core/dist/errors/UserCancelledError';
import { PerpsDepositRegistrationError } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositRegistrar';
import {
    PerpsDepositRequote,
    PerpsDepositReview,
    PerpsDepositServiceError
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositService';
import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import {
    fundingCoinDecimals,
    fundingCoinSymbol
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { PerpsKeyRegistration } from '@tonkeeper/core/dist/service/perps/funding/perpsKeyRegistration';
import { PerpsOperationError } from '@tonkeeper/core/dist/service/perps/funding/perpsOperationSender';
import { PerpsApiError } from '@tonkeeper/core/dist/service/perps/perpsApi';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { ConfirmActionResult } from '../../../../../components/shared/ConfirmActionResult';
import {
    fiatOf,
    useNativeAsset
} from '../../../../../components/transfer/multichain/SendConfirmShell';
import {
    perpsUsdValue,
    usePerpsAnalytics,
    usePerpsDepositClosedReport,
    usePerpsDepositFailedReport
} from '../../../../../hooks/analytics/perps';
import { useAppContext } from '../../../../../hooks/appContext';
import { useAppSdk } from '../../../../../hooks/appSdk';
import { useTranslation } from '../../../../../hooks/translation';
import { Modal } from '../../../../../primitives/Modal';
import {
    usePayPerpsDeposit,
    usePerpsDepositReview
} from '../../../../../state/perps/usePerpsDeposit';
import { useLeaveForPerpsRegionSheet } from '../../../../../state/perps/perpsRegionSheet';
import { useActiveAccount } from '../../../../../state/wallet';
import { PerpsDepositAsset } from './PerpsDepositAssetCell';
import { perpsDepositRefusalText } from './perpsDepositText';
import { PerpsDepositConfirmView, PerpsDepositConfirmViewProps } from './PerpsDepositConfirmView';
import { PerpsConfirmAction } from '../PerpsConfirmAction';

const CLOSE_AFTER_DONE_MS = 1800;

type Translate = ReturnType<typeof useTranslation>['t'];

const paymentErrorText = (error: unknown, feeSymbol: string, t: Translate): string => {
    if (
        error instanceof UserCancelledError ||
        (error as Error)?.message === 'Cancel auth request'
    ) {
        return t('transaction_cancelled');
    }
    const kind =
        error instanceof PerpsDepositServiceError ||
        error instanceof PerpsOperationError ||
        error instanceof PerpsDepositRegistrationError
            ? error.kind
            : undefined;
    if (kind === 'quoteExpired' || kind === 'staleAuthorization') {
        return t('perps_deposit_quote_expired');
    }
    if (kind === 'requoted') return t('perps_deposit_quote_changed');
    if (kind === 'insufficientNetworkFee' || kind === 'insufficientFunds') {
        return t('multichain_swap_insufficient_fee_token', { symbol: feeSymbol });
    }
    if (
        kind === 'accountCreationPending' ||
        (error instanceof PerpsApiError && error.isAccountCreationPending)
    ) {
        return t('perps_deposit_account_creation_pending');
    }
    return t('perps_deposit_failed');
};

const withRequote = (review: PerpsDepositReview, requote: PerpsDepositRequote) => ({
    ...review,
    quote: requote.quote,
    networkFeeUnits: requote.networkFeeUnits,
    feeUnknownUntilApproved: requote.feeUnknownUntilApproved,
    creditedUnits: requote.quote.depositAmountUnits,
    expiresAtMs: requote.quote.expiresAtMs,
    estimatedDurationSeconds: requote.quote.estimatedDurationSeconds,
    providerFees: requote.quote.providerFees
});

/**
 * The Fees row. With every part priced in dollars it is one sum; otherwise
 * the network fee leads in its own coin, with the rest in dollars under it.
 * The hint names the gas on both chains and what the provider keeps.
 */
const feeRow = (
    review: PerpsDepositReview,
    coinPriceUsd: BigNumber | undefined,
    t: Translate
): PerpsDepositConfirmViewProps['fee'] => {
    const { network } = review.quote.sourceAsset;
    const { providerFees } = review;
    if (review.networkFeeUnits === undefined) return { value: '—' };
    const coins = new BigNumber(review.networkFeeUnits.toString()).shiftedBy(
        -fundingCoinDecimals(network)
    );
    const amount = `${formatAmount(coins)} ${fundingCoinSymbol(network)}`;
    if (!providerFees) return { value: `≈ ${amount}` };

    const gas = providerFees.destinationGasUsd;
    const provider = providerFees.providerUsd;
    // A first deposit's network fee also pays for the Lighter account it creates.
    const details = (networkFee: string) =>
        t(
            review.createsAccount
                ? 'perps_deposit_activation_fee_details'
                : 'perps_deposit_fee_details',
            { network: networkFee, provider: formatPerpsUsd(provider) }
        );
    if (coinPriceUsd) {
        const networkUsd = coins.multipliedBy(coinPriceUsd).plus(gas);
        return {
            value: `≈ ${formatPerpsUsd(networkUsd.plus(provider))}`,
            hint: details(formatPerpsUsd(networkUsd))
        };
    }
    const dollars = gas.plus(provider);
    return {
        value: `≈ ${amount}`,
        sub: dollars.gt(0) ? `+ ${formatPerpsUsd(dollars)}` : undefined,
        hint: details(gas.gt(0) ? `${formatPerpsUsd(gas)} + ${amount}` : amount)
    };
};

/**
 * Confirmation of a deposit to the perps account. The quote is asked anew for
 * the amount and renewed while the screen is open; confirming pays the quote
 * that is on screen.
 */
export const PerpsDepositConfirmScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack: () => void;
    onDone: () => void;
    asset: PerpsDepositAsset;
    amount: BigNumber;
    /** The trading key the deposit registers when it creates the account. */
    registration?: PerpsKeyRegistration;
    /** The trading key is still being derived: nothing is quoted until it is known. */
    awaitingRegistration?: boolean;
    /** Where the deposit flow was opened from. */
    source: PerpsDepositSourceScreen;
    /** The price of one US dollar in the user's fiat, as the amount screen reads it. */
    dollarPrice?: BigNumber;
}> = ({
    isOpen,
    onClose,
    onBack,
    onDone,
    asset,
    amount,
    registration,
    awaitingRegistration,
    source,
    dollarPrice
}) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const sdk = useAppSdk();
    const account = useActiveAccount();
    const pay = usePayPerpsDeposit(asset);
    const busy = pay.isLoading || pay.isSuccess;
    const state = usePerpsDepositReview(asset, amount, busy, registration, awaitingRegistration);
    const [payError, setPayError] = useState<string>();
    const [payRegionRefused, setPayRegionRefused] = useState(false);
    const [passcodeCancelled, setPasscodeCancelled] = useState(false);
    const [requoted, setRequoted] = useState<{
        review: PerpsDepositReview;
        requote: PerpsDepositRequote;
    }>();
    const [feeAccepted, setFeeAccepted] = useState(false);
    useLeaveForPerpsRegionSheet(
        payRegionRefused || (state.kind === 'refused' && state.refusal.kind === 'regionRestricted')
            ? { source: 'backend', flow: 'deposit' }
            : undefined,
        onClose
    );

    const reviewed = state.kind === 'ready' ? state.review : undefined;
    // A quote that replaced the confirmed one is shown in its place until the user confirms it.
    const shownRequote = reviewed && requoted?.review === reviewed ? requoted.requote : undefined;
    const review = reviewed && shownRequote ? withRequote(reviewed, shownRequote) : reviewed;
    const network = review?.quote.sourceAsset.network;
    const feeCoin = useNativeAsset(network ?? '');
    const feeSymbol = network ? fundingCoinSymbol(network) : asset.symbol;

    useEffect(() => {
        if (!pay.isSuccess) return undefined;
        const handle = window.setTimeout(onDone, CLOSE_AFTER_DONE_MS);
        return () => window.clearTimeout(handle);
    }, [pay.isSuccess, onDone]);

    // The chain's coin pays the fee, and the amount too when it is the
    // source: a payment the balance does not cover would be signed and then
    // fail on chain.
    const coversFee = (feeUnits: bigint): boolean => {
        if (!review) return true;
        const spendsCoin = review.quote.sourceAsset.tokenAddress === undefined;
        const required = feeUnits + (spendsCoin ? review.quote.sourceAmountUnits : 0n);
        return new BigNumber(feeCoin?.balance ?? 0).gte(required.toString());
    };
    const feeShortage = review?.networkFeeUnits !== undefined && !coversFee(review.networkFeeUnits);
    const feeUnknown = review !== undefined && review.networkFeeUnits === undefined;
    const needsFeeAcknowledgement = feeUnknown && review.feeUnknownUntilApproved;
    const feeBlocked = feeUnknown && !review.feeUnknownUntilApproved;
    const analytics = usePerpsAnalytics();
    usePerpsDepositFailedReport(
        'confirm',
        state.kind === 'refused'
            ? perpsDepositRefusalErrorType(state.refusal)
            : feeShortage
            ? 'insufficient_network_fee'
            : undefined,
        {
            assetId: asset.assetId,
            refusal: state.kind === 'refused' ? state.refusal : undefined,
            balanceUsd: perpsUsdValue(
                asset.balance,
                asset.price,
                dollarPrice ?? new BigNumber(NaN)
            ),
            amountUsd: perpsUsdValue(amount, asset.price, dollarPrice ?? new BigNumber(NaN))
        }
    );
    const reportClosed = usePerpsDepositClosedReport('confirm', asset.assetId);

    const refusalText =
        state.kind !== 'refused'
            ? undefined
            : perpsDepositRefusalText(state.refusal, t) ?? t('multichain_swap_quote_unavailable');
    const error =
        payError ??
        refusalText ??
        (feeShortage
            ? t('multichain_swap_insufficient_fee_token', { symbol: feeSymbol })
            : feeBlocked
            ? t('multichain_swap_quote_unavailable')
            : undefined);

    const onConfirm = async () => {
        if (!reviewed) return;
        setPayError(undefined);
        setPasscodeCancelled(false);
        try {
            const outcome = await pay.mutateAsync({
                review: reviewed,
                acceptUnknownFee: needsFeeAcknowledgement && feeAccepted,
                shownRequote: shownRequote?.quote,
                validateNetworkFee: feeUnits => {
                    if (!coversFee(feeUnits)) {
                        throw new PerpsDepositServiceError('insufficientNetworkFee');
                    }
                }
            });
            void analytics.depositConfirmed(source, asset.assetId, outcome.operationId);
            sdk.hapticNotification('success');
        } catch (e) {
            sdk.hapticNotification('error');
            const errorType = perpsDepositPaymentErrorType(e);
            if (errorType) {
                void analytics.depositFailed('confirm', errorType, {
                    assetId: asset.assetId,
                    backendCode: perpsPaymentBackendCode(e)
                });
            } else if (
                e instanceof UserCancelledError ||
                (e as Error)?.message === 'Cancel auth request'
            ) {
                setPasscodeCancelled(true);
            }
            if (e instanceof PerpsDepositServiceError && e.kind === 'requoted' && e.requote) {
                setRequoted({ review: reviewed, requote: e.requote });
                setPayError(paymentErrorText(e, feeSymbol, t));
                return;
            }
            if (e instanceof PerpsApiError && e.code === 'region_restricted') {
                setPayRegionRefused(true);
                return;
            }
            setPayError(paymentErrorText(e, feeSymbol, t));
        }
    };

    const closeUnpaid = () => {
        if (!busy) {
            void reportClosed(perpsConfirmClosedState(passcodeCancelled, !!error));
        }
        onClose();
    };

    const credited = review
        ? formatPerpsUsd(
              new BigNumber(review.creditedUnits.toString()).shiftedBy(-PERPS_USDC_DECIMALS)
          )
        : undefined;
    const seconds = review?.estimatedDurationSeconds;
    // A relayed payment can spend a little less than was typed: the quote names what leaves.
    const relayed = review?.quote.relayPaymentUnits;
    const sent =
        relayed !== undefined
            ? new BigNumber(relayed.toString()).shiftedBy(-asset.decimals)
            : amount;

    return (
        <Modal
            isOpen={isOpen}
            onClose={closeUnpaid}
            onBack={busy ? undefined : onBack}
            variant="content"
        >
            <PerpsDepositConfirmView
                assetId={asset.assetId}
                symbol={asset.symbol}
                image={asset.image}
                walletName={account.name}
                walletEmoji={account.emoji}
                amount={`${formatAmount(sent)} ${asset.symbol}`}
                amountFiat={fiatOf(fiat, sent, asset.price)}
                toAccount={credited}
                minReceived={credited}
                fee={
                    review &&
                    feeRow(review, fiat === FiatCurrencies.USD ? feeCoin?.price : undefined, t)
                }
                arrivalMinutes={
                    seconds === undefined ? undefined : Math.max(1, Math.ceil(seconds / 60))
                }
                arrivalPending={!review && !error}
                arrivalNote={
                    review?.createsAccount ? t('perps_funding_account_activation_note') : undefined
                }
                error={error}
                feeAcknowledgement={
                    needsFeeAcknowledgement
                        ? {
                              warning: t('perps_deposit_fee_unknown_warning'),
                              label: t('perps_deposit_fee_unknown_confirm'),
                              checked: feeAccepted,
                              onChange: setFeeAccepted
                          }
                        : undefined
                }
                action={
                    pay.isSuccess ? (
                        <ConfirmActionResult variant="done" label={t('send_done')} />
                    ) : (
                        <PerpsConfirmAction
                            loading={pay.isLoading}
                            disabled={
                                !review ||
                                feeShortage ||
                                feeBlocked ||
                                (needsFeeAcknowledgement && !feeAccepted)
                            }
                            onConfirm={onConfirm}
                        />
                    )
                }
            />
        </Modal>
    );
};
