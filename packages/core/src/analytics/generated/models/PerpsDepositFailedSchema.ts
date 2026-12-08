/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The top-up screen or its confirmation shows the user an error that stops the deposit, or (screen = background) finds one before anything is shown. On the top-up screen (screen = amount): the quote of the entered amount failed, asked for as the amount is typed or by the tap on its button; the form itself refuses the amount the user stopped typing on, after the same 0.5 s pause that asks for a quote: over the balance (insufficient_balance) or under the minimum it shows (below_minimum); or, on Android, a payment of this wallet is still in flight (deposit_in_progress, once per opening). On the confirmation (screen = confirm): its check of the network fee, as it opens or after a fee method is picked, finds nothing that covers the fee (insufficient_network_fee); preparing the payment fails (Android); a new quote fails; or the payment fails. Sent each time such an error appears, once per refused amount on the form, so one opening can send it several times: count openings or users, not events. Not sent for a cancelled passcode or a declined review, when the asset list fails to load (perps_deposit_started then has no eligible_assets_count), or when the Perps service refuses for the region: the top-up closes and perps_region_restricted_shown is sent with source = backend. Found before it is shown (screen = background): the quote the top-up screen asks for on its own to learn the minimum of the picked asset (as it opens, and again when another asset is picked or the list is reloaded) finds that the deposit provider refuses this wallet's address (address_blocked) before the quote of a typed amount has found it for that asset. Sent at most once per opening, for the first probe that finds it; after an asset switch that can be when an amount is already typed. Not sent while the screen finishes a payment signed earlier (iOS), which shows no block. When a typed amount's quote finds the block first, and for the gateway asset, USDC on Ethereum, which asks no such quote (its minimum is known), the block is sent only with screen = amount. The screen shows the error as soon as an amount is typed and sends it with screen = amount, so a blocked opening can send background and then amount for the same block: count distinct users.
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
     * - no_quote: the service has no quote for this amount or asset, or its answer could not be read (Android; iOS shows both as failed)
     * - service_unavailable: the Perps service could not be reached or is down (Android; iOS shows it as failed)
     * - quote_expired: the quote lapsed, whether or not the confirmation got a new one (iOS says so also when the relayer or the emulation refuses the payment before sending; Android sends those as failed)
     * - quote_changed: the quote or its fee re-read after the passcode is worse than the reviewed one, so nothing was sent
     * - deposit_in_progress: another deposit of this wallet is still in progress (iOS: the one creating the Perps account; Android: a payment still in flight), so this one waits
     * - address_blocked: the deposit provider refuses transfers from this wallet's address on the chain of the asset (an AML block), whatever the amount; the Perps service answers the quote with reason invalid_sender_address
     * - failed: any other error, also a payment the app cannot tell the outcome of
     *
     */
    error_type: 'below_minimum' | 'insufficient_balance' | 'insufficient_network_fee' | 'no_quote' | 'service_unavailable' | 'quote_expired' | 'quote_changed' | 'deposit_in_progress' | 'address_blocked' | 'failed';
};

