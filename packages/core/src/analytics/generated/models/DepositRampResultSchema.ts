/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { AssetSchema } from './AssetSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampFailureReasonSchema } from './RampFailureReasonSchema';
import type { RampFiatCurrencySchema } from './RampFiatCurrencySchema';
import type { RampPaymentMethodSchema } from './RampPaymentMethodSchema';
import type { RampProviderModeSchema } from './RampProviderModeSchema';
import type { RampProviderNameSchema } from './RampProviderNameSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * How a native onramp payment ended, sent by "Buy crypto" with MoonPay once per session (tx_id), with the final outcome. The payment status sheet sends it when it learns the outcome (outcome_source = status_sheet). When the sheet is closed, or stops following, before MoonPay settles a payment it has named, the app keeps asking MoonPay about the purchase while it is in the foreground and its main screen or history shows the purchases (every 30 seconds, after a restart too, for up to a week), and sends the event once MoonPay reports it completed or failed (outcome_source = background). Such a session may never get one: the app not opened again within the week, a MoonPay session that expired, a purchase MoonPay will not tell this customer about; count it like a session whose app was killed, a tx_id without a deposit_ramp_result. A merchant's page opens outside the app and reports no outcome, so merchants send no deposit_ramp_result. Versions before this behaviour (iOS before TK-6807, Android until its part of TK-6807) send it when the sheet closes, with pending for a payment MoonPay still processed and no later outcome.
 *
 */
export type DepositRampResultSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
    buy_asset: AssetSchema;
    sell_asset: RampFiatCurrencySchema;
    payment_method: RampPaymentMethodSchema;
    provider_name: RampProviderNameSchema;
    provider_mode?: RampProviderModeSchema;
    /**
     * The tx_id of the deposit_continue_to_ramp_provider this payment started with
     */
    tx_id: string;
    /**
     * - success: MoonPay completed the payment
     * - failed: MoonPay refused or failed it; the reason is in failure_reason
     * - pending: only from versions before TK-6807 (see above): the user
     * closed the status sheet while MoonPay was still processing the
     * payment, and its outcome was not sent later
     * - unknown: the app could not learn the outcome: MoonPay named no
     * transaction for the payment (newer versions follow a named one and
     * send its outcome later), or, on versions before TK-6807, the sheet
     * closed before a named payment's outcome settled (those versions did
     * not follow it) or MoonPay did not answer
     * - cancelled: the customer stopped the payment before MoonPay made a transaction: closed the
     * status sheet before MoonPay's window opened, or closed MoonPay's window or 3DS page. Once
     * MoonPay has named the transaction, the payment may still go through, so the outcome is
     * MoonPay's: a closed 3DS page gets one look, a closed window is followed like any named
     * transaction, and both end in MoonPay's outcome, sent later if the sheet does not wait
     *
     */
    outcome: 'success' | 'failed' | 'pending' | 'unknown' | 'cancelled';
    failure_reason?: RampFailureReasonSchema;
    /**
     * Who learned the outcome:
     *
     * - status_sheet: the payment status sheet, while the user waited on it
     * - background: the app later, after the sheet was closed or stopped following the payment
     * before MoonPay settled it; the event is sent when MoonPay settles it, so its time is not
     * the session's (take the session's time from its deposit_continue_to_ramp_provider)
     *
     * Optional: versions before TK-6807 do not send it; there, every result is the sheet's.
     *
     */
    outcome_source?: 'status_sheet' | 'background';
};

