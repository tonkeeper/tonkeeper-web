/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User left the top-up without paying: closed the top-up screen (screen = amount) or its confirmation (screen = confirm) with back, a swipe or the close button. Sent once per closing. Not sent after perps_deposit_confirmed, when the region sheet replaces the top-up (perps_region_restricted_shown), when the app is closed or killed with the screen open, or when going from the amount to the confirmation and back. last_state is what the screen showed as it was closed. asset is the asset picked on the screen. duration_ms is the time from the opening of that screen to its closing. can_reach_minimum says, whatever last_state is, whether the spendable balance of asset covers the minimum deposit the top-up screen knows for it as the screen is closed.
 *
 */
export type PerpsDepositClosedSchema = {
    eventName: string;
    /**
     * The screen that was closed:
     *
     * - amount: the top-up screen, where the amount is entered
     * - confirm: the confirmation that the button under the amount opens
     *
     */
    screen: 'amount' | 'confirm';
    /**
     * What the screen showed as it was closed:
     *
     * - no_amount: no amount entered (screen = amount)
     * - quote_loading: an amount entered, its quote not back yet (screen = amount)
     * - error_shown: the screen shows an error (the last perps_deposit_failed)
     * - ready: the button that goes on was on: the amount was ready to go on, or the confirmation was ready to pay
     * - fee_picker: the confirmation's fee method picker or its fee shortage sheet was open, or closed without a pick (screen = confirm)
     * - passcode: the passcode or biometrics was cancelled and the user then closed the screen under it: the confirmation on Android and web (screen = confirm); on iOS the top-up screen (screen = amount), or the confirmation when the passcode opened over it; on iOS it stays until the amount, the asset or the payment changes
     *
     */
    last_state: 'no_amount' | 'quote_loading' | 'error_shown' | 'ready' | 'fee_picker' | 'passcode';
    asset?: AssetSchema;
    /**
     * Milliseconds from the opening of the closed screen to its closing.
     *
     */
    duration_ms?: number;
    /**
     * Sent with every last_state, for both screens: true when the balance of asset covers the minimum deposit the top-up screen knows for it at the moment of closing (the minimum it shows and refuses smaller amounts against); false when the balance is under it. Compared in units of the asset, so it needs no price. The balance is the spendable one: a coin of the chain keeps its network fee reserve, a token is compared whole, so true means the minimum is within what the user can spend; a token's fee in the chain's coin is a separate shortfall. Builds before these fixes compare the whole balance of a coin: iOS before TK-8384, web before TK-8386, and Android before TK-8385 when /network-fees has not loaded or lists no perps fee for the asset. Absent when the screen does not know the minimum of asset yet: its minimum quote has not come back or failed, or the asset list failed to load. A fact of the closing moment, also for a user who never typed an amount.
     *
     */
    can_reach_minimum?: boolean;
};

