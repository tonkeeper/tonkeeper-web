/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * - add_funds: Every deposit screen except "Buy crypto", in a TON or multichain wallet: Add Funds and the screens of its options, and the entries that open one of them directly (Receive from a token's screen, history or a send; the fiat payment methods with the flag off).
 * - buy_crypto: The multichain "Buy crypto" screen of the native onramp, which opens directly without Add Funds behind `android_moonpay_ramp_enabled` / `ios_moonpay_ramp_enabled`.
 *
 * It is optional on the events that had it before "Buy crypto". App versions released before it and clients without "Buy crypto" (web) do not send it there; a missing value means `add_funds`. Android sends it on both screens from the release with TK-5448; iOS from TK-6211, on both screens too. It is required on deposit_ramp_entry, deposit_ramp_quote_result and deposit_ramp_checkout_exit; the last two are sent on "Buy crypto" only, always with `buy_crypto`.
 *
 */
export type DepositScreenSchema = 'add_funds' | 'buy_crypto';
