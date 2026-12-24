import { FC, useRef, useState } from 'react';
import BigNumber from 'bignumber.js';

import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { PERPS_USDC_ETHEREUM_ASSET_ID } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { perpsRequoteDecision } from '@tonkeeper/core/dist/service/perps/funding/perpsDepositRequote';
import { perpsWithdrawDebitUnits } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawQuote';
import {
    PerpsWithdrawReview,
    PerpsWithdrawServiceError
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawService';
import { PerpsWithdrawQuoteError } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawQuote';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { useAppContext } from '../../../../../hooks/appContext';
import { useAppSdk } from '../../../../../hooks/appSdk';
import { useNavigate } from '../../../../../hooks/router/useNavigate';
import { useTranslation } from '../../../../../hooks/translation';
import { useDebouncedValue } from '../../../../../hooks/useDebouncedValue';
import { useIsOnline } from '../../../../../hooks/useIsOnline';
import { useToast } from '../../../../../hooks/useNotification';
import { multichainHistoryPerpsPath } from '../../../../../libs/routes';
import { perpsAvailableBalance, usePerpsAccount } from '../../../../../state/perps/usePerpsAccount';
import {
    usePayPerpsWithdraw,
    usePerpsWithdrawDestinations,
    usePerpsWithdrawReview,
    usePerpsWithdrawReviewer
} from '../../../../../state/perps/usePerpsWithdraw';
import { PerpsDepositAssetSheet } from '../deposit/PerpsDepositAssetSheet';
import { PerpsFundingDetailsSheet } from '../PerpsFundingDetailsSheet';
import { PerpsFundingFeeLine } from '../PerpsFundingForm';
import { PerpsPriceChangedAlert } from '../PerpsPriceChangedAlert';
import { PerpsWithdrawForm, withdrawPayoutText } from './PerpsWithdrawForm';
import { perpsWithdrawFeeUsd, usdOfUnits } from './perpsWithdrawFee';
import { perpsWithdrawErrorText, PERPS_MINIMUM_WITHDRAWAL_USD } from './perpsWithdrawText';

const MINIMUM_WITHDRAWAL_USD = new BigNumber(PERPS_MINIMUM_WITHDRAWAL_USD);
const QUOTE_DEBOUNCE_MS = 400;

/**
 * Withdraw from the perps account on one screen: the amount in dollars and
 * the wallet asset it is paid out in. The payout assets are a fixed list,
 * held or not, USDC on Ethereum first picked. Tapping Withdraw signs the
 * quote on screen; one that lapsed is asked for again and signed in the same
 * tap unless the new one pays out less. Once the withdrawal is out the flow
 * closes onto the perps history, with a word that its arrival is reported.
 */
export const PerpsWithdrawFlow: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const { fiat } = useAppContext();
    const navigate = useNavigate();
    const toast = useToast();
    const online = useIsOnline();
    const { data: account } = usePerpsAccount();
    const destinations = usePerpsWithdrawDestinations();
    const assets = destinations.assets;
    const [selectedId, setSelectedId] = useState<string>();
    const [choosing, setChoosing] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const [amount, setAmount] = useState(() => new BigNumber(0));
    const [sending, setSending] = useState(false);
    const sendingRef = useRef(false);
    const [payError, setPayError] = useState<string>();
    const [priceChange, setPriceChange] = useState<{ next: PerpsWithdrawReview; shown: bigint }>();

    const asset = destinations.isLoading
        ? undefined
        : assets.find(a => a.assetId === (selectedId ?? PERPS_USDC_ETHEREUM_ASSET_ID)) ?? assets[0];
    const placeholder = asset ?? {
        assetId: PERPS_USDC_ETHEREUM_ASSET_ID,
        symbol: '',
        decimals: 6,
        balance: new BigNumber(0)
    };
    const available = perpsAvailableBalance(account);
    const quotable =
        asset !== undefined &&
        amount.gte(MINIMUM_WITHDRAWAL_USD) &&
        (available === undefined || amount.lte(available));
    const typedKey = quotable ? amount.toFixed() : '0';
    const settledKey = useDebouncedValue(typedKey, QUOTE_DEBOUNCE_MS);
    const reviewState = usePerpsWithdrawReview(
        placeholder,
        new BigNumber(settledKey),
        sending,
        quotable && online
    );
    const reviewer = usePerpsWithdrawReviewer(placeholder);
    const pay = usePayPerpsWithdraw();
    if (!asset) return null;

    const review = reviewState.kind === 'ready' ? reviewState.review : undefined;
    const quoteLoading = quotable && (typedKey !== settledKey || reviewState.kind === 'loading');
    const refusalText =
        reviewState.kind === 'refused'
            ? perpsWithdrawErrorText(reviewState.error, t, t('perps_form_no_quote'))
            : undefined;
    const noQuoteText = t('perps_form_no_quote');

    const sent = (outcome: 'sent' | 'followed') => {
        sdk.hapticNotification('success');
        onClose();
        navigate(multichainHistoryPerpsPath());
        toast(
            t(outcome === 'sent' ? 'perps_withdraw_sent_notice' : 'perps_withdraw_check_history')
        );
    };

    const fail = (error: unknown) => {
        if (error instanceof PerpsWithdrawServiceError && error.kind === 'sendUnknown') {
            sent('followed');
            return;
        }
        const text = perpsWithdrawErrorText(error, t, t('perps_form_withdraw_send_failed'));
        if (text) sdk.hapticNotification('error');
        setPayError(text);
    };

    const payoutTextOf = (units: bigint, decimals: number) =>
        withdrawPayoutText(units, decimals, asset.symbol);
    const payoutOf = (target: PerpsWithdrawReview) =>
        payoutTextOf(target.quote.minimumOutputUnits, target.destinationDecimals);

    const payReview = async (target: PerpsWithdrawReview, baseline: bigint, requoted = false) => {
        try {
            await pay.mutateAsync(target);
            sent('sent');
        } catch (e) {
            const lapsed =
                (e instanceof PerpsWithdrawServiceError && e.kind === 'quoteExpired') ||
                (e instanceof PerpsWithdrawQuoteError && e.kind === 'expired');
            if (!lapsed || requoted) {
                fail(e);
                return;
            }
            let fresh: PerpsWithdrawReview;
            try {
                fresh = await reviewer(amount);
            } catch (refused) {
                fail(refused);
                return;
            }
            const decision = perpsRequoteDecision({
                shownCreditUnits: baseline,
                nextCreditUnits: fresh.quote.minimumOutputUnits,
                feeMethodChanged: false,
                needsTopUp: false,
                readsSame: payoutTextOf(baseline, fresh.destinationDecimals) === payoutOf(fresh)
            });
            if (decision === 'askPriceChanged') {
                setPriceChange({ next: fresh, shown: baseline });
                return;
            }
            await payReview(fresh, baseline, true);
        }
    };

    const run = async (target: PerpsWithdrawReview) => {
        if (sendingRef.current) return;
        sendingRef.current = true;
        setSending(true);
        setPayError(undefined);
        setPriceChange(undefined);
        try {
            await payReview(target, target.quote.minimumOutputUnits);
        } finally {
            sendingRef.current = false;
            setSending(false);
        }
    };

    const feeUsd =
        review &&
        perpsWithdrawFeeUsd(review, fiat === FiatCurrencies.USD ? asset.price : undefined);
    const seconds = review?.quote.estimatedDurationSeconds;

    const fee: PerpsFundingFeeLine = !online
        ? { kind: 'message', text: t('perps_error_offline'), tone: 'error' }
        : quoteLoading
        ? { kind: 'loading' }
        : reviewState.kind === 'refused'
        ? { kind: 'message', text: refusalText ?? noQuoteText, tone: 'error' }
        : feeUsd
        ? { kind: 'ready', text: t('perps_form_fee_approx', { fee: formatPerpsUsd(feeUsd) }) }
        : { kind: 'hidden' };
    const payable = online && review !== undefined && !quoteLoading && !sending;

    return (
        <>
            <PerpsWithdrawForm
                isOpen={isOpen}
                onClose={() => {
                    if (!sendingRef.current) onClose();
                }}
                available={available}
                minimum={MINIMUM_WITHDRAWAL_USD}
                asset={asset}
                onAmountChange={next => {
                    setAmount(next);
                    setPayError(undefined);
                }}
                onChooseAsset={() => setChoosing(true)}
                payout={review && `≈ ${payoutOf(review)}`}
                fee={fee}
                onFeeClick={() => setDetailsOpen(true)}
                payable={payable}
                sending={sending}
                sendError={payError}
                onWithdraw={() => review && void run(review)}
            />
            <PerpsDepositAssetSheet
                isOpen={isOpen && choosing}
                onClose={() => setChoosing(false)}
                assets={assets}
                selectedAssetId={asset.assetId}
                withoutConversionNote
                onSelect={next => {
                    setSelectedId(next.assetId);
                    setChoosing(false);
                }}
            />
            <PerpsFundingDetailsSheet
                isOpen={isOpen && detailsOpen && review !== undefined}
                onClose={() => setDetailsOpen(false)}
                title={t('perps_form_withdraw_details')}
                rows={[
                    {
                        label: t('perps_withdraw_you_withdraw'),
                        value: review
                            ? formatPerpsUsd(usdOfUnits(perpsWithdrawDebitUnits(review.quote)))
                            : '—'
                    },
                    {
                        label: t('perps_confirm_you_receive'),
                        value: review ? payoutOf(review) : '—'
                    },
                    {
                        label: t('perps_deposit_fees'),
                        value: feeUsd ? `≈ ${formatPerpsUsd(feeUsd)}` : '—'
                    },
                    {
                        label: t('perps_funding_arrival_time'),
                        value:
                            seconds === undefined
                                ? '—'
                                : t('perps_deposit_up_to_minutes', {
                                      minutes: Math.max(1, Math.ceil(seconds / 60))
                                  })
                    }
                ]}
                action={{
                    label: t('perps_withdraw'),
                    disabled: !payable,
                    onClick: () => {
                        setDetailsOpen(false);
                        if (review) void run(review);
                    }
                }}
            />
            <PerpsPriceChangedAlert
                isOpen={isOpen && priceChange !== undefined}
                kind="withdraw"
                next={priceChange ? payoutOf(priceChange.next) : ''}
                shown={
                    priceChange
                        ? withdrawPayoutText(priceChange.shown, asset.decimals, asset.symbol)
                        : ''
                }
                onAccept={() => priceChange && void run(priceChange.next)}
                onClose={() => setPriceChange(undefined)}
            />
        </>
    );
};
