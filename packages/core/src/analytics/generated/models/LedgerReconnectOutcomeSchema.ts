/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * How a reconnect ended:
 *
 * - success: the link is back and the request goes on
 * - failed: the wallet gave up; failure_type says why, and the try of
 * the request fails with it
 * - cancelled: the request ended before the reconnect did — the user
 * closed it in the app, or the screen that asked for it went away
 *
 */
export type LedgerReconnectOutcomeSchema = 'success' | 'failed' | 'cancelled';
