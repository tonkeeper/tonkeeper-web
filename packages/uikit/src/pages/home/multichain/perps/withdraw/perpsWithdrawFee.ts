import BigNumber from 'bignumber.js';

import { PERPS_USDC_DECIMALS } from '@tonkeeper/core/dist/service/perps/funding/perpsFundingAmount';
import { perpsWithdrawDebitUnits } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawQuote';
import { PerpsWithdrawReview } from '@tonkeeper/core/dist/service/perps/funding/perpsWithdrawService';

export const usdOfUnits = (units: bigint): BigNumber =>
    new BigNumber(units.toString()).shiftedBy(-PERPS_USDC_DECIMALS);

/**
 * The fee the withdrawal costs in dollars: Lighter's transfer fee, or what
 * the route keeps when the payout can be priced and that is more.
 */
export const perpsWithdrawFeeUsd = (
    review: PerpsWithdrawReview,
    priceUsd: BigNumber | undefined
): BigNumber => {
    const { quote } = review;
    const lighterFee = usdOfUnits(quote.feeUnits);
    if (!priceUsd?.gt(0)) return lighterFee;
    const received = new BigNumber(quote.minimumOutputUnits.toString())
        .shiftedBy(-review.destinationDecimals)
        .times(priceUsd);
    return BigNumber.max(lighterFee, usdOfUnits(perpsWithdrawDebitUnits(quote)).minus(received));
};
