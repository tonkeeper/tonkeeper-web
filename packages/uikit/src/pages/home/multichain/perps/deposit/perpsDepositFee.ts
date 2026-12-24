import BigNumber from 'bignumber.js';

import {
    PerpsDepositRequote,
    PerpsDepositReview
} from '@tonkeeper/core/dist/service/perps/funding/perpsDepositService';
import {
    fundingCoinDecimals,
    fundingCoinSymbol
} from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAssetId';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { formatAmount } from '@tonkeeper/core/dist/utils/numberFormat';

import { useTranslation } from '../../../../../hooks/translation';

type Translate = ReturnType<typeof useTranslation>['t'];

/** The review a quote that replaced it would make. */
export const withRequote = (
    review: PerpsDepositReview,
    requote: PerpsDepositRequote
): PerpsDepositReview => ({
    ...review,
    quote: requote.quote,
    networkFeeUnits: requote.networkFeeUnits,
    feeUnknownUntilApproved: requote.feeUnknownUntilApproved,
    creditedUnits: requote.quote.depositAmountUnits,
    expiresAtMs: requote.quote.expiresAtMs,
    estimatedDurationSeconds: requote.quote.estimatedDurationSeconds,
    providerFees: requote.quote.providerFees
});

export interface PerpsDepositFeeText {
    /** The fee as one amount. */
    value: string;
    /** The rest, in dollars, under a fee led by the network coin. */
    sub?: string;
    /** Names the gas on both chains and what the provider keeps. */
    hint?: string;
}

const feeDetails = (
    review: PerpsDepositReview,
    networkFee: string,
    provider: BigNumber,
    t: Translate
) =>
    t(
        review.createsAccount
            ? 'perps_deposit_activation_fee_details'
            : 'perps_deposit_fee_details',
        {
            network: networkFee,
            provider: formatPerpsUsd(provider)
        }
    );

/**
 * The fee of a deposit whose network fee Battery or a token pays: that fee
 * leads in its own unit, with the rest in dollars under it.
 */
export const perpsRelayedFeeText = (
    review: PerpsDepositReview,
    networkFee: string,
    t: Translate
): PerpsDepositFeeText => {
    const { providerFees } = review;
    const value = `≈ ${networkFee}`;
    if (!providerFees) return { value };
    const gas = providerFees.destinationGasUsd;
    const dollars = gas.plus(providerFees.providerUsd);
    return {
        value,
        sub: dollars.gt(0) ? `+ ${formatPerpsUsd(dollars)}` : undefined,
        hint: feeDetails(
            review,
            gas.gt(0) ? `${formatPerpsUsd(gas)} + ${networkFee}` : networkFee,
            providerFees.providerUsd,
            t
        )
    };
};

/**
 * The fee of a deposit. With every part priced in dollars it is one sum;
 * otherwise the network fee leads in its own coin, with the rest in dollars
 * under it.
 */
export const perpsDepositFeeText = (
    review: PerpsDepositReview,
    coinPriceUsd: BigNumber | undefined,
    t: Translate
): PerpsDepositFeeText => {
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
    const details = (networkFee: string) => feeDetails(review, networkFee, provider, t);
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
