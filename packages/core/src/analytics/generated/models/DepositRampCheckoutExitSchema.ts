/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampFiatCurrencySchema } from './RampFiatCurrencySchema';
import type { RampPaymentMethodSchema } from './RampPaymentMethodSchema';
import type { RampProviderModeSchema } from './RampProviderModeSchema';
import type { RampProviderNameSchema } from './RampProviderNameSchema';
import type { RampSourceSchema } from './RampSourceSchema';
/**
 * On "Buy crypto" only: a known stop after an accepted "Continue" (deposit_click_ramp_insert_amount_continue) and before the handoff to the provider (deposit_continue_to_ramp_provider). Sent once per stop, by the code that learns its cause. A handoff that succeeds and anything after it (the status sheet, deposit_ramp_result) send none, and nothing is sent when the app is closed or killed in between. So an accepted "Continue" ends in a handoff, an exit, or no event. There is no session before the handoff, so there is no `tx_id`. The selection and provider fields are those of the "Continue" and are sent when known, as on deposit_ramp_quote_result.
 *
 */
export type DepositRampCheckoutExitSchema = {
    eventName: string;
    from: RampSourceSchema;
    deposit_screen: DepositScreenSchema;
    /**
     * - auth_cancelled: the user closed the provider's sign-in before
     * finishing it
     * - auth_error: the provider's sign-in failed
     * - retry_required: this tap ended before payment and the screen needs
     * another tap, for example after successful sign-in
     * - merchant_url_missing: the merchant returned no usable widget URL
     * - payment_start_failed: the payment or merchant order could not start
     *
     */
    exit_reason: 'auth_cancelled' | 'auth_error' | 'retry_required' | 'merchant_url_missing' | 'payment_start_failed';
    buy_asset?: AssetSchema;
    sell_asset?: RampFiatCurrencySchema;
    payment_method?: RampPaymentMethodSchema;
    provider_name?: RampProviderNameSchema;
    provider_mode?: RampProviderModeSchema;
};

