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
 * On "Buy crypto" only: whether the current purchase setup (asset, fiat currency, payment method, provider and amount) got an offer. Sent for the first quote of an opening that settles, then once more each time a change the user makes (an asset, currency, payment method or provider picked, an amount typed) settles to a quote; a typed amount counts once, when its quote settles, not per keystroke. A background refresh of an unchanged setup and a quote replaced by a newer request before it settled send nothing. The selection and provider fields are the setup the quote was for and are sent when known; no price, amount or URL is sent. Count users to measure the share who see an offer.
 *
 */
export type DepositRampQuoteResultSchema = {
    eventName: string;
    from: RampSourceSchema;
    deposit_screen: DepositScreenSchema;
    /**
     * - available: a provider offers the setup, so the user can continue
     * - unavailable: the quote settled with no offer for the setup (no
     * provider takes the asset, currency, payment method or amount)
     * - error: the quote request failed, so the app could not tell
     *
     */
    quote_status: 'available' | 'unavailable' | 'error';
    buy_asset?: AssetSchema;
    sell_asset?: RampFiatCurrencySchema;
    payment_method?: RampPaymentMethodSchema;
    provider_name?: RampProviderNameSchema;
    provider_mode?: RampProviderModeSchema;
};

