/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
/**
 * User tapped the button under the amount on the top-up screen to go on to the confirmation. Sent on each tap while the button is on (an amount is entered, within the balance and not under the minimum the screen shows; Android also turns it off after a quote error a retry cannot fix, while iOS keeps it on and the tap asks again), whatever comes of it: the confirmation opens, or the request fails and perps_deposit_failed tells why (a request the Perps service refuses for the region closes the top-up and sends perps_region_restricted_shown instead). A later tap sends it again, also one that retries a failed quote, so count users or openings, not taps. A tap that finishes a payment signed earlier (iOS shows the button for it when the screen opens on such a payment) is not sent: it is not a new attempt, and perps_deposit_confirmed skips it too. asset is the asset the amount is paid in, as on perps_deposit_confirmed. amount_bucket is the entered amount in US dollars at the price the screen shows for the asset, as a range rather than the exact amount, which could single out the payment on chain; absent when the asset has no price.
 *
 */
export type PerpsDepositContinueClickedSchema = {
    eventName: string;
    asset: AssetSchema;
    amount_bucket?: BalanceBucketSchema;
};

