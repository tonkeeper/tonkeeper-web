/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampFiatCurrencySchema } from './RampFiatCurrencySchema';
import type { RampProviderNameSchema } from './RampProviderNameSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * A step of the deposit flow failed or came back empty. One event per failure, sent where the code decides what to show: a message, an empty state, or nothing (a silent fallback, a loader that never ends, a tap that does nothing). Not sent for outcomes that have their own event: deposit_ramp_quote_result (Buy crypto quotes), deposit_ramp_checkout_exit and deposit_ramp_result. A Retry that fails again sends it again, so count users per step and error_type. In the deposit flow this event replaces error_shown: send deposit_error, not both.
 * step: - add_funds: the Add Funds layout (cards, options) - asset_picker: the list of assets or chains to buy - payment_method: payment methods for an asset and currency - amount: the amount screen (providers, quote) - continue: Continue on the amount screen (order, widget URL) - p2p: the P2P market session - send_asset: the deposit address of "Buy TON with crypto" / "Buy USDT with stablecoins" - receive: the Receive screen (address or account) - buy_crypto: the Buy crypto screen outside its quote and checkout events (payment methods, merchants, cards, currencies)
 * error_type: - load_failed: a request failed - empty: the request succeeded with nothing to show (no methods, no providers) - not_available: the asset, pair or country is not supported - quote_failed: no quote came back - order_failed: the order was not created - widget_url_missing: the order or merchant has no URL to open - p2p_session_failed: the P2P session was not created - address_failed: no deposit address - card_failed: a card could not be added or removed - offline: no network connection - amount_below_min / amount_above_max: the amount entered is outside the
 * provider's limits and Continue is blocked. Sent once per opening of the
 * amount screen for each of the two, when the limit message first shows,
 * not on every keystroke; never with the amount or the limit itself. Buy
 * crypto reports limits through deposit_ramp_quote_result = unavailable
 * and does not send these.
 *
 */
export type DepositErrorSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    deposit_screen?: DepositScreenSchema;
    add_funds_option?: AddFundsOptionSchema;
    step: 'add_funds' | 'asset_picker' | 'payment_method' | 'amount' | 'continue' | 'p2p' | 'send_asset' | 'receive' | 'buy_crypto';
    error_type: 'load_failed' | 'empty' | 'not_available' | 'quote_failed' | 'order_failed' | 'widget_url_missing' | 'p2p_session_failed' | 'address_failed' | 'card_failed' | 'offline' | 'amount_below_min' | 'amount_above_max';
    /**
     * What the user sees: a message (toast, inline text, error screen with Retry), an empty state, or nothing.
     *
     */
    shown_as: 'message' | 'empty_state' | 'none';
    /**
     * The HTTP status or the backend's error code when the client has one (404, country_blocked, no_merchant_supports_pair); absent otherwise. Never the error text.
     *
     */
    error_code?: string;
    fiat_currency?: RampFiatCurrencySchema;
    provider_name?: RampProviderNameSchema;
};

