/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The withdrawal of a blocked Perps account failed, and the app shows the error. A cancelled passcode sends nothing. Sent each time such an error is shown, so one attempt can send it again after a fresh review (amount_changed): count users or attempts, not events. A withdrawal whose broadcast outcome is unknown counts as sent (perps_blocked_withdraw_confirmed), not as an error. iOS from TK-7370, Android from TK-7488.
 *
 */
export type PerpsBlockedWithdrawFailedSchema = {
    eventName: string;
    /**
     * Where the error was found:
     *
     * - home: the review that the Withdraw button of the banner starts: it reads the balance and prices the gas. On Android the button opens the confirmation screen at once and the review runs as it opens, with the error shown on that screen; its retry is home too until a review has been shown
     * - confirm: the payment on the confirmation screen, or the fresh review it makes after the balance changed (on Android also the retry of a failed fresh review)
     *
     */
    screen: 'home' | 'confirm';
    /**
     * The error:
     *
     * - below_minimum: the withdrawable balance is under 1 USDC (with open positions 5% of the balance stays behind)
     * - insufficient_network_fee: the wallet holds too little ETH for the gas
     * - amount_changed: before signing, the balance fell under the reviewed amount or the network fee rose above the reviewed one; the app shows a fresh review
     * - in_flight: an earlier withdrawal is still on its way
     * - failed: any other error
     *
     */
    error_type: 'below_minimum' | 'insufficient_network_fee' | 'amount_changed' | 'in_flight' | 'failed';
};

