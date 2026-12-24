/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * User acted on a fee problem on the send screen: Retry on the network
 * fee row of the confirmation, or an option of the insufficient-funds
 * sheet or of the TRON fee options screen (which a TRON transfer opens
 * instead of the sheet while Battery is enabled). Sent once per action,
 * after the error_shown (flow = transfer) it answers; operation_id joins
 * the two and the op_attempt / op_terminal of the operation the problem
 * came up in.
 *
 * Android only for now (the send screen of a single-chain wallet).
 *
 */
export type SendFeeActionSchema = {
    eventName: string;
    /**
     * Source location where send was opened (same value as in send_open event)
     */
    from: 'wallet_screen' | 'jetton_screen' | 'deep_link' | 'tonconnect_local' | 'tonconnect_remote' | 'qr_code' | 'walletconnect';
    /**
     * What the user did:
     *
     * - retry: tapped Retry on the network fee row, shown after the fee
     * could not be estimated (an error or no answer within 20 seconds)
     * and after an insufficient-funds sheet or the TRON fee options
     * screen; the new estimate starts a new op_attempt
     * - top_up: opened a way to get the missing asset: from the sheet
     * (buy TON, receive TRX, the DeFi section of the browser for a
     * token) or from the TRON fee options screen (receive TON or TRX)
     * - recharge_battery: opened the Battery top-up from the sheet or
     * from the TRON fee options screen
     * - dismiss: closed the sheet or the TRON fee options screen without
     * a pick (the close button, back or a swipe down)
     * - other: anything else the fee row, the sheet or the TRON fee
     * options screen offers that the values above do not name; Android
     * sends none yet
     *
     */
    action: 'retry' | 'top_up' | 'recharge_battery' | 'dismiss' | 'other';
    /**
     * operation_id of the error_shown this action answers: the fee
     * estimation (op_attempt / op_terminal with operation = emulate) for
     * retry and for a sheet or the TRON fee options screen shown before
     * Confirm; the send (operation = send) for the Battery charges sheet
     * shown after Confirm.
     *
     */
    operation_id: string;
};

