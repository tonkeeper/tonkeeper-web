/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { PerpsOrderLeverageSchema } from './PerpsOrderLeverageSchema';
import type { PerpsOrderSideSchema } from './PerpsOrderSideSchema';
import type { PerpsOrderTypeSchema } from './PerpsOrderTypeSchema';
/**
 * The form that opens a position refuses the amount: its balance row shows that the margin of the amount (the size divided by the leverage) is under the minimum margin the form shows (below_minimum) or more than the available balance of the Perps account (insufficient_balance; also an amount at or over the minimum while the account does not exist yet). The row changes at once; the event waits until the error has stayed for 0.5 s with the same input: the typed text and its input mode (dollars or the asset), the leverage, the order type and the limit price. An amount typed digit by digit is so sent once, for the amount the user stopped on. Max, or a new leverage, order type or limit price that leaves the amount refused, sends it the same way. A market price move that changes the margin of the same input does not restart the wait and sends nothing new. Sent again for each new input or error type that is refused, so one opening can send it several times: count users, not events. The event follows the balance row only: it is sent also when the form shows an auto close warning at the same time, and not for a refusal after Review (perps_order_failed with stage = prepare). The form shows neither error while it loads, shows a load error, or the market does not trade. The minimum margin is the larger of $1 and the margin the venue's minimum order of the market needs at this leverage and price (iOS, Android and web use $1 until that is known); it is not sent: it is an exact amount. iOS, Android and web show the same row. side, asset, leverage and order_type are what the form shows; asset is the market, lighter/mainnet/market/{market_index}. margin_bucket is the margin of the amount and perps_balance_bucket the available balance, both in US dollars as ranges rather than exact amounts. perps_balance_bucket is 0 when the account is empty or does not exist yet, and absent while the balance is not loaded. can_reach_minimum (only with below_minimum) compares the available balance with the minimum margin shown.
 *
 */
export type PerpsOrderFormErrorSchema = {
    eventName: string;
    side: PerpsOrderSideSchema;
    asset: AssetSchema;
    leverage: PerpsOrderLeverageSchema;
    order_type: PerpsOrderTypeSchema;
    /**
     * The error the balance row shows:
     *
     * - below_minimum: the margin of the amount is under the minimum margin the form shows
     * - insufficient_balance: the margin of the amount is more than the available balance, or the Perps account does not exist yet
     *
     */
    error_type: 'below_minimum' | 'insufficient_balance';
    margin_bucket: BalanceBucketSchema;
    perps_balance_bucket?: BalanceBucketSchema;
    /**
     * Only with error_type = below_minimum: true when the available balance of the Perps account is at least the minimum margin the form shows at the current leverage and price, so a larger amount would pass that minimum; false when the whole balance is under it (also when the account does not exist yet). Absent while the balance is not loaded.
     *
     */
    can_reach_minimum?: boolean;
};

