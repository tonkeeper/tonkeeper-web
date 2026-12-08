/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { AssetSchema } from './AssetSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampProviderModeSchema } from './RampProviderModeSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * How a native onramp payment ended, sent by "Buy crypto" with MoonPay once per session (tx_id), when its payment status sheet learns the outcome or is closed before. A merchant's page opens outside the app and reports no outcome, so merchants send no deposit_ramp_result.
 *
 */
export type DepositRampResultSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
    buy_asset: AssetSchema;
    /**
     * Carried from deposit_continue_to_ramp_provider
     */
    sell_asset: string;
    /**
     * Carried from deposit_continue_to_ramp_provider
     */
    payment_method: string;
    /**
     * Carried from deposit_continue_to_ramp_provider
     */
    provider_name: string;
    provider_mode?: RampProviderModeSchema;
    /**
     * The tx_id of the deposit_continue_to_ramp_provider this payment started with
     */
    tx_id: string;
    /**
     * - success: MoonPay completed the payment
     * - failed: MoonPay refused or failed it; the reason is in failure_reason
     * - pending: the user closed the status sheet while MoonPay was still
     * processing the payment
     * - unknown: the app could not learn the outcome (MoonPay did not
     * answer, or named no transaction to follow)
     * - cancelled: the customer stopped the payment before MoonPay made a transaction: closed the
     * status sheet before MoonPay's window opened, or closed MoonPay's window or 3DS page. Once
     * MoonPay has named the transaction, the payment may still go through, so the outcome is
     * MoonPay's: a closed 3DS page gets one look (`unknown` if MoonPay still processes it), a
     * closed window is followed like any named transaction (`pending` if the sheet is closed
     * while MoonPay processes it)
     *
     */
    outcome: 'success' | 'failed' | 'pending' | 'unknown' | 'cancelled';
    /**
     * Only with outcome = failed:
     *
     * - declined: the card or the bank declined the payment
     * - limit_reached: the user's MoonPay limit is reached
     * - quote_rejected: MoonPay refused the quote
     * - not_confirmed: a confirmation step timed out (3DS, the card or bank
     * check, the identity check)
     * - unavailable: MoonPay does not serve the user
     * - verification_pending: MoonPay is still verifying the user's identity
     * - verification_unavailable: MoonPay cannot verify the user
     * - no_response: MoonPay stopped answering during the payment
     * - transaction_cancelled: MoonPay reports the transaction as cancelled (its failureReason
     * `cancelled`); a customer's own cancel before MoonPay made a transaction is outcome = cancelled instead
     * - unknown: any other failure
     *
     */
    failure_reason?: 'declined' | 'limit_reached' | 'quote_rejected' | 'not_confirmed' | 'unavailable' | 'verification_pending' | 'verification_unavailable' | 'no_response' | 'transaction_cancelled' | 'unknown';
};

