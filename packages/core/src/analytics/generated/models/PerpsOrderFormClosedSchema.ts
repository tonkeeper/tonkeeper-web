/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { PerpsMaxSelectedSchema } from './PerpsMaxSelectedSchema';
import type { PerpsOrderLeverageSchema } from './PerpsOrderLeverageSchema';
import type { PerpsOrderSideSchema } from './PerpsOrderSideSchema';
import type { PerpsOrderTypeSchema } from './PerpsOrderTypeSchema';
/**
 * User closed the form that opens a position without going on to the confirmation: the close button, on Android also the system back, on web also Escape or a click outside the window. Sent once per closing. Not sent when Review opens the confirmation, when the form opens the top-up, a sheet (leverage, order type, auto close) or the limit price screen over itself (coming back and then closing the form sends it; on web the top-up replaces the form, which opens again empty after it), when the flow closes after an order (perps_order_submitted), when the app closes the form itself after a load failure, or when the app is closed or killed with the form open. last_state is what the form showed as it was closed. side, asset, leverage and order_type are what the form showed; asset is the market, lighter/mainnet/market/{market_index}. margin_bucket is the margin of the amount (the size divided by the leverage) in US dollars as a range rather than the exact amount, absent with last_state = no_amount and loading. leverage is absent with last_state = loading. max_selected says whether the amount was set with Max and not changed after. duration_ms is the time from the opening of the form to its closing, also the time spent in screens opened over it.
 *
 */
export type PerpsOrderFormClosedSchema = {
    eventName: string;
    side: PerpsOrderSideSchema;
    asset: AssetSchema;
    leverage?: PerpsOrderLeverageSchema;
    order_type: PerpsOrderTypeSchema;
    /**
     * What the form showed as it was closed:
     *
     * - loading: the form had not loaded the market yet (it shows a loader)
     * - no_amount: the form has loaded and holds no amount: the field is empty or zero (a size under the market's size step counts as an amount)
     * - below_minimum: the balance row shows the minimum margin (as perps_order_form_error with error_type = below_minimum), whatever else the form shows
     * - insufficient_balance: the balance row shows insufficient funds (as perps_order_form_error with error_type = insufficient_balance), whatever else the form shows
     * - ready: Review was on
     * - not_ready: an amount is entered, the balance row shows no error and Review is off: a load error, a market that does not trade, a missing limit price, an auto close that is not valid, or a review still being prepared
     *
     */
    last_state: 'loading' | 'no_amount' | 'below_minimum' | 'insufficient_balance' | 'ready' | 'not_ready';
    margin_bucket?: BalanceBucketSchema;
    max_selected?: PerpsMaxSelectedSchema;
    /**
     * Milliseconds from the opening of the form to its closing.
     *
     */
    duration_ms: number;
};

