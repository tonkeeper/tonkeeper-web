/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { AssetSchema } from './AssetSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampProviderModeSchema } from './RampProviderModeSchema';
import type { RampSourceSchema } from './RampSourceSchema';
/**
 * User tapped "Continue" on the ramp insert amount screen, or on "Buy crypto". Sent on every tap the screen accepts, except on "Buy crypto" with P2P, which has no provider and sends deposit_continue_to_p2p_market only. On "Buy crypto" it is sent once per accepted tap on "Continue", Apple Pay or Google Pay, also when the tap first opens the provider's sign-in (from TK-6735 on iOS and TK-6736 on Android; before, a tap that opened the sign-in was not always sent), and not again when the payment starts. A tap that only adds a card, the 3DS check after the handoff and other taps on the screen are not sent. Each accepted tap ends in deposit_continue_to_ramp_provider (the handoff), deposit_ramp_checkout_exit (a known stop before it) or, when the app is closed or killed in between, nothing.
 *
 */
export type DepositClickRampInsertAmountContinueSchema = {
    eventName: string;
    from: RampSourceSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
    buy_asset: AssetSchema;
    /**
     * Carried from deposit_view_fiat_payment_method
     */
    sell_asset: string;
    /**
     * Carried from deposit_click_fiat_payment_method
     */
    payment_method: string;
    /**
     * The provider of the offer at the "Continue" tap. On the Add Funds flow it is the one picked before the amount screen, the same as in deposit_view_ramp_insert_amount. On "Buy crypto" the app picks the offer for the current asset, payment method and amount, so it can differ from the provider of deposit_view_ramp_insert_amount (sent once per opening); split a funnel by provider from this event on, not from the view.
     *
     */
    provider_name: string;
    provider_mode?: RampProviderModeSchema;
};

