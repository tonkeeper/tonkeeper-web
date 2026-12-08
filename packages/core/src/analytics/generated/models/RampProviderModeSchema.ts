/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * How the app buys through the provider of the event:
 *
 * - headless: MoonPay's native checkout in the app, on "Buy crypto" only. "Continue" starts the payment in the app and its payment status sheet sends deposit_ramp_result; it includes a "Continue" that first signs the user in to MoonPay.
 * - merchant: the provider's page (widget) opens outside the app: any merchant, the `moonpay` merchant widget included, which "Buy crypto" offers when MoonPay's native checkout does not take the purchase. On Add Funds, deposit_continue_to_ramp_provider sends `merchant` when it hands the purchase over to the provider's widget.
 *
 * `provider_name = MoonPay` does not tell the two apart: the native checkout and the `moonpay` merchant widget both send it. Like `provider_name`, it is the mode of the provider at the event: on deposit_view_ramp_insert_amount (sent once per opening) the provider first known, which can change before the tap (a merchant picked in the provider sheet, a MoonPay sign-in that hands the purchase over to the merchants). On deposit_click_ramp_insert_amount_continue it is the checkout path selected at the tap, including headless when Continue opens MoonPay sign-in; on deposit_continue_to_ramp_provider it is the mode the purchase was actually handed over in. So split a funnel by mode on the handoff. On deposit_ramp_quote_result and deposit_ramp_checkout_exit it is the mode of the offer the event is about, when known. This property is optional. On "Buy crypto" app versions before it do not send it; on those, a MoonPay session is headless when its `tx_id` has a deposit_ramp_result. iOS sends it there from TK-6529, Android from TK-6530. On Add Funds it is sent on deposit_continue_to_ramp_provider only, by iOS from TK-6735 and Android from TK-6736; the other Add Funds events, web and older versions do not send it.
 *
 */
export type RampProviderModeSchema = 'headless' | 'merchant';
