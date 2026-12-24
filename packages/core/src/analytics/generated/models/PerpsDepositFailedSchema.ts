/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BackendCodeSchema } from './BackendCodeSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { BatteryOfferedSchema } from './BatteryOfferedSchema';
import type { BatterySufficientSchema } from './BatterySufficientSchema';
/**
 * The top-up screen or its confirmation shows the user an error that stops the deposit, or (screen = background) finds one before anything is shown. On the top-up screen (screen = amount): the quote of the entered amount failed, asked for as the amount is typed or by the tap on its button; the form itself refuses the amount the user stopped typing on, after the same 0.5 s pause that asks for a quote: over the balance (insufficient_balance) or under the minimum it shows (below_minimum); or, on Android, a payment of this wallet is still in flight (deposit_in_progress, once per opening). On the confirmation (screen = confirm): its check of the network fee, as it opens or after a fee method is picked, finds nothing that covers the fee (insufficient_network_fee); preparing the payment fails (Android); a new quote fails; or the payment fails. Sent each time such an error appears, once per refused amount on the form, so one opening can send it several times: count openings or users, not events. Not sent for a cancelled passcode or a declined review, when the asset list fails to load (perps_deposit_started then has no eligible_assets_count), or when the Perps service refuses for the region: the top-up closes and perps_region_restricted_shown is sent with source = backend. asset is the asset picked on the screen when the error appears. The network is part of the asset id: with insufficient_network_fee, a coin asset (e.g. eth/mainnet/coin) lacks the amount plus the fee, a token (e.g. eth/mainnet/erc20/...) lacks the chain's coin for the fee. can_reach_minimum (only with below_minimum): the spendable balance of asset (after a coin's network fee reserve) covers the minimum the screen shows, so a larger amount would pass. amount_bucket (only with below_minimum): the entered amount at the price the screen shows, as a dollar range, as on perps_deposit_continue_clicked; absent when the screen has no price for the asset. The minimum itself is not sent: it is an exact amount. With insufficient_network_fee, battery_offered, battery_sufficient and gasless_offered say which ways around the fee were offered. backend_code is the reason the Perps service or the deposit provider gave (details.reason, e.g. invalid_sender_address) when the error comes from its answer; absent for an error the app finds itself. Found before it is shown (screen = background): the quote the top-up screen asks for on its own to learn the minimum of the picked asset (as it opens, and again when another asset is picked or the list is reloaded) finds that the deposit provider refuses this wallet's address (address_blocked) before the quote of a typed amount has found it for that asset. Sent at most once per opening, for the first probe that finds it; after an asset switch that can be when an amount is already typed. Not sent while the screen finishes a payment signed earlier (iOS), which shows no block. When a typed amount's quote finds the block first, and for the gateway asset, USDC on Ethereum, which asks no such quote (its minimum is known), the block is sent only with screen = amount. The screen shows the error as soon as an amount is typed and sends it with screen = amount, so a blocked opening can send background and then amount for the same block: count distinct users.
 *
 */
export type PerpsDepositFailedSchema = {
    eventName: string;
    /**
     * Where the error is shown, or found before it is shown:
     *
     * - amount: the top-up screen, where the amount is entered
     * - confirm: the confirmation that the button under the amount opens
     * - background: the top-up screen's own minimum quote for the picked asset (as it opens or after another asset is picked) found the error; nothing is shown for it yet
     *
     */
    screen: 'amount' | 'confirm' | 'background';
    /**
     * The error the screen shows:
     *
     * - below_minimum: the amount is under the minimum deposit: the one the screen shows, or what the quote finds is left after the route's fees
     * - insufficient_balance: the amount exceeds the balance, or the amount and the chain's own fee together do
     * - insufficient_network_fee: the wallet lacks the chain's coin for the network fee
     * - no_quote: the service has no quote for this amount or asset, or its answer could not be read (iOS from 26.12.0: the service refuses the asset, or the app refuses the quote it got; a quote the screen cannot show is failed; earlier iOS builds send failed)
     * - service_unavailable: the Perps service could not be reached or is down (iOS from 26.12.0: only an answer that says so, a 5xx or a retryable error; a connection that fails is failed; earlier iOS builds send failed)
     * - quote_expired: the quote lapsed, whether or not the confirmation got a new one (iOS says so also when the relayer or the emulation refuses the payment before sending; Android sends those as failed)
     * - quote_changed: the quote or its fee re-read after the passcode is worse than the reviewed one, so nothing was sent
     * - deposit_in_progress: another deposit of this wallet is still in progress (iOS: the one creating the Perps account; Android: a payment still in flight), so this one waits
     * - address_blocked: the deposit provider refuses transfers from this wallet's address on the chain of the asset (an AML block), whatever the amount; the Perps service answers the quote with reason invalid_sender_address
     * - failed: any other error, also a payment the app cannot tell the outcome of
     *
     */
    error_type: 'below_minimum' | 'insufficient_balance' | 'insufficient_network_fee' | 'no_quote' | 'service_unavailable' | 'quote_expired' | 'quote_changed' | 'deposit_in_progress' | 'address_blocked' | 'failed';
    asset?: AssetSchema;
    /**
     * Only with error_type = below_minimum: true when the spendable balance of asset is at least the minimum the screen shows, so a larger amount would pass; false when it is under the minimum. A coin of the chain keeps its network fee reserve, a token is compared whole, as on perps_deposit_closed.can_reach_minimum (with the same exceptions for builds before TK-8384, TK-8385 and TK-8386). Absent with other error types and when the minimum is not known. For users who leave the top-up without this error (for example without typing an amount), perps_deposit_closed.can_reach_minimum gives the same fact at the closing.
     *
     */
    can_reach_minimum?: boolean;
    battery_offered?: BatteryOfferedSchema;
    battery_sufficient?: BatterySufficientSchema;
    /**
     * Only with error_type = insufficient_network_fee: the fee picker offered paying the fee with a token of the source chain through the relayer.
     *
     */
    gasless_offered?: boolean;
    backend_code?: BackendCodeSchema;
    amount_bucket?: BalanceBucketSchema;
};

