/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * User acted on the top-up's network fee shortage: the sheet or picker the app shows after perps_deposit_failed with error_type = insufficient_network_fee. Sent once per action. action says what the user did; the deposit's own outcome comes from perps_deposit_confirmed and its fee_asset.
 *
 */
export type PerpsDepositFeeActionSchema = {
    eventName: string;
    /**
     * Where the shortage was shown:
     *
     * - amount: the top-up screen
     * - confirm: the confirmation
     *
     */
    screen: 'amount' | 'confirm';
    /**
     * What the user did:
     *
     * - use_battery: picked Battery charges to pay the fee
     * - recharge_battery: opened the Battery top-up
     * - use_gasless: picked a token of the source chain through the relayer
     * - top_up_coin: opened a way to get the chain's coin (receive, buy, swap)
     * - dismiss: closed the sheet without a pick
     * - other: anything else the sheet offers
     *
     */
    action: 'use_battery' | 'recharge_battery' | 'use_gasless' | 'top_up_coin' | 'dismiss' | 'other';
};

