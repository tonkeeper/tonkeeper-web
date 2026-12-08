/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerFailureTypeSchema } from './LedgerFailureTypeSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { LedgerReconnectOutcomeSchema } from './LedgerReconnectOutcomeSchema';
import type { LedgerReconnectReasonSchema } from './LedgerReconnectReasonSchema';
import type { LedgerRequestPurposeSchema } from './LedgerRequestPurposeSchema';
import type { LedgerTransportSchema } from './LedgerTransportSchema';
/**
 * The wallet connected to the Ledger again on its own, without asking the user, in the middle of a request: after the Ledger dropped the link as it opened or closed an app (reason = app_switch), or after the link dropped (reason = connection_lost, a ledger_connection_lost before it). Sent once per reconnect, when it ends, with its outcome and how long it took. A multichain Ledger gives up after 25 seconds (outcome = failed with failure_type). The TON-only Ledger screens try until the Ledger is back or the user closes them, so their reconnect ends in success or cancelled, or in failed with failure_type when the USB connection fails for good.
 *
 */
export type LedgerReconnectSchema = {
    eventName: string;
    purpose: LedgerRequestPurposeSchema;
    reason: LedgerReconnectReasonSchema;
    outcome: LedgerReconnectOutcomeSchema;
    /**
     * Milliseconds from the start of the reconnect to its end.
     */
    duration_ms: number;
    failure_type?: LedgerFailureTypeSchema;
    ledger_model?: LedgerModelSchema;
    ledger_transport?: LedgerTransportSchema;
};

