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
 * User sees the amount entry screen for the onramp purchase. On "Buy crypto", where the amount sits on the screen itself: sent once per opening, as soon as the provider is known: with MoonPay when its payment methods load, with a merchant at its first offer; `provider_name` is the merchant or `MoonPay`.
 *
 */
export type DepositViewRampInsertAmountSchema = {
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
     * Name of the onramp provider. On "Buy crypto" the provider first known at the opening (MoonPay, or the merchant of the first offer); the later events carry the provider at the tap, which can differ.
     *
     */
    provider_name: string;
    provider_mode?: RampProviderModeSchema;
};

