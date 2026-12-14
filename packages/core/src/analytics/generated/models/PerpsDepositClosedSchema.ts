/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User left the top-up without paying: closed the top-up screen (screen = amount) or its confirmation (screen = confirm) with back, a swipe or the close button. Sent once per closing. Not sent after perps_deposit_confirmed, when the region sheet replaces the top-up (perps_region_restricted_shown), when the app is closed or killed with the screen open, or when going from the amount to the confirmation and back. last_state is what the screen showed as it was closed. asset is the asset picked on the screen. duration_ms is the time from the opening of that screen to its closing.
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
     * - passcode: the passcode or biometrics was cancelled and the user closed the confirmation (screen = confirm)
     *
     */
    last_state: 'no_amount' | 'quote_loading' | 'error_shown' | 'ready' | 'fee_picker' | 'passcode';
    asset?: AssetSchema;
    /**
     * Milliseconds from the opening of the closed screen to its closing.
     *
     */
    duration_ms?: number;
};

