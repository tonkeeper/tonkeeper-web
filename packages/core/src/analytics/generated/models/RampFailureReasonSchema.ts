/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Why MoonPay failed a payment of "Buy crypto", only with outcome = failed:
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
export type RampFailureReasonSchema = 'declined' | 'limit_reached' | 'quote_rejected' | 'not_confirmed' | 'unavailable' | 'verification_pending' | 'verification_unavailable' | 'no_response' | 'transaction_cancelled' | 'unknown';
