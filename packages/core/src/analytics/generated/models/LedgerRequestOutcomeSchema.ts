/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * How a request to the Ledger ended:
 *
 * - success: the device answered
 * - rejected: the user declined on the device
 * - failed: the request ended on any other failure (failure_type says
 * which), after the user closed the error or the failure allowed no
 * retry
 * - cancelled: the user closed the request in the app, or the screen that
 * asked for it went away
 *
 */
export type LedgerRequestOutcomeSchema = 'success' | 'rejected' | 'failed' | 'cancelled';
