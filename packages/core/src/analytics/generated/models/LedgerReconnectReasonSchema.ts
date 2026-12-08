/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Why the wallet connected to the Ledger again in the middle of a
 * request:
 *
 * - app_switch: the Ledger dropped the link as it opened or closed an
 * app — a Ledger does this on its own, so it is not a fault
 * - connection_lost: the link dropped unexpectedly; a
 * ledger_connection_lost is sent just before
 *
 */
export type LedgerReconnectReasonSchema = 'app_switch' | 'connection_lost';
