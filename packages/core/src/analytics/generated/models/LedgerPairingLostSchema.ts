/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerAppStateSchema } from './LedgerAppStateSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { LedgerRequestPurposeSchema } from './LedgerRequestPurposeSchema';
/**
 * The phone and the Ledger of a wallet already paired no longer share a Bluetooth bond: the Ledger was reset or replaced, or the pairing was removed on the phone or on the Ledger. The wallet cannot connect over Bluetooth until the user removes the Ledger in the phone's Bluetooth settings and pairs it again, which the error screen offers. Sent each time a try of a request runs into it, so a user who retries sends it again: count users. The request's ledger_request_result carries failure_type = pairing_lost as well. Pairing a new Ledger that fails is failure_type = pairing_refused, not this. Multichain Ledger only: the TON-only Ledger screens cannot tell a lost bond from a dropped link.
 *
 */
export type LedgerPairingLostSchema = {
    eventName: string;
    purpose: LedgerRequestPurposeSchema;
    app_state: LedgerAppStateSchema;
    ledger_model?: LedgerModelSchema;
};

