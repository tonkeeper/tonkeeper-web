import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import { parsePerpsFundingAssetId } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { perpsWithdrawDebitUnits } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawQuote';
import {
    PerpsWithdrawReview,
    PerpsWithdrawServiceError
} from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawService';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { useAppContext } from '../../../../../hooks/appContext';
import { useAppSdk } from '../../../../../hooks/appSdk';
import { useTranslation } from '../../../../../hooks/translation';
import { Modal } from '../../../../../primitives/Modal';
import {
    usePayPerpsWithdraw,
    usePerpsWithdrawReview
} from '../../../../../state/perps/usePerpsWithdraw';
import { networkLabel } from '../../multichain-utils';
import { TokenCellIcon } from '../../TokenCell';
import { PerpsDepositAsset } from '../deposit/PerpsDepositAssetCell';
import { PerpsConfirmRow, PerpsConfirmView } from '../PerpsConfirmView';
import { perpsWithdrawErrorText } from './perpsWithdrawText';
import { PerpsConfirmAction } from '../PerpsConfirmAction';

const usd = (units: bigint): BigNumber =>
    new BigNumber(units.toString()).shiftedBy(-PERPS_USDC_DECIMALS);

/**
 * The fee the withdrawal costs in dollars: Lighter's transfer fee, or what
 * the route keeps when the payout can be priced and that is more.
 */
const feeUsd = (review: PerpsWithdrawReview, priceUsd: BigNumber | undefined): BigNumber => {
    const { quote } = review;
    const lighterFee = usd(quote.feeUnits);
    if (!priceUsd?.gt(0)) return lighterFee;
    const received = new BigNumber(quote.minimumOutputUnits.toString())
        .shiftedBy(-review.destinationDecimals)
        .times(priceUsd);
    return BigNumber.max(lighterFee, usd(perpsWithdrawDebitUnits(quote)).minus(received));
};

/**
 * Confirmation of a withdrawal from the perps account. The quote is asked
 * for the amount and renewed while the screen is open; confirming signs the
 * quote on screen. Back and close wait while the withdrawal is being sent,
 * so its outcome never lands on a screen nobody sees.
 */
export const PerpsWithdrawConfirmScreen: FC<{
    isOpen: boolean;
    onClose: () => void;
    onBack: () => void;
    /** The withdrawal is out, or may be: `followed` when its send had no answer. */
    onSent: (outcome: 'sent' | 'followed') => void;
    asset: PerpsDepositAsset;
    amount: BigNumber;
}> = ({ isOpen, onClose, onBack, onSent, asset, amount }) => {
    const { t } = useTranslation();
    const { fiat } = useAppContext();
    const sdk = useAppSdk();
    const pay = usePayPerpsWithdraw();
    const busy = pay.isLoading || pay.isSuccess;
    const state = usePerpsWithdrawReview(asset, amount, busy);
    const [payError, setPayError] = useState<string>();

    const review = state.kind === 'ready' ? state.review : undefined;
    const network = parsePerpsFundingAssetId(asset.assetId)?.network;
    const error =
        payError ??
        (state.kind === 'refused'
            ? perpsWithdrawErrorText(state.error, t, t('multichain_swap_quote_unavailable'))
            : undefined);

    const onConfirm = async () => {
        if (!review || busy) return;
        setPayError(undefined);
        try {
            await pay.mutateAsync(review);
            sdk.hapticNotification('success');
            onSent('sent');
        } catch (e) {
            if (e instanceof PerpsWithdrawServiceError && e.kind === 'sendUnknown') {
                onSent('followed');
                return;
            }
            const text = perpsWithdrawErrorText(e, t, t('perps_withdraw_failed'));
            if (text) sdk.hapticNotification('error');
            setPayError(text);
        }
    };

    const seconds = review?.quote.estimatedDurationSeconds;
    const rows: PerpsConfirmRow[] = [
        {
            label: t('perps_withdraw_you_withdraw'),
            value: review && formatPerpsUsd(usd(perpsWithdrawDebitUnits(review.quote)))
        },
        {
            label: t('perps_confirm_you_receive'),
            value:
                review &&
                `${formatAmount(
                    new BigNumber(review.quote.minimumOutputUnits.toString()).shiftedBy(
                        -review.destinationDecimals
                    )
                )} ${asset.symbol}`
        },
        {
            label: t('send_network_fee'),
            value:
                review &&
                `≈ ${formatPerpsUsd(
                    feeUsd(review, fiat === FiatCurrencies.USD ? asset.price : undefined)
                )}`
        }
    ];
    // Held as a skeleton while the quote loads, so the card keeps its height
    // when a quote with an arrival time lands.
    if ((!review && !error) || seconds !== undefined) {
        rows.push({
            label: t('perps_funding_arrival_time'),
            value:
                seconds !== undefined
                    ? t('perps_deposit_up_to_minutes', {
                          minutes: Math.max(1, Math.ceil(seconds / 60))
                      })
                    : undefined
        });
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={busy ? () => undefined : onClose}
            onBack={busy ? undefined : onBack}
            variant="content"
        >
            <PerpsConfirmView
                icon={
                    <TokenCellIcon
                        assetId={asset.assetId}
                        image={asset.image}
                        className="size-24 bg-backgroundContentTint"
                    />
                }
                title={`${t('perps_withdraw')} ${asset.symbol}`}
                titleNote={network && networkLabel(network)}
                rows={rows}
                error={error}
                action={
                    <PerpsConfirmAction loading={busy} disabled={!review} onConfirm={onConfirm} />
                }
            />
        </Modal>
    );
};
