/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerAppSchema } from './LedgerAppSchema';
import type { LedgerAppSettingSchema } from './LedgerAppSettingSchema';
import type { LedgerFailureTypeSchema } from './LedgerFailureTypeSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { LedgerRequestOutcomeSchema } from './LedgerRequestOutcomeSchema';
import type { LedgerRequestPurposeSchema } from './LedgerRequestPurposeSchema';
import type { LedgerTransportSchema } from './LedgerTransportSchema';
/**
 * A request to the Ledger ended — sent exactly once per request, whatever screen asked for it, so the success rate, the time a hardware step takes and the reasons it fails can be read per purpose, model, transport and app. A request the user retried after a failure is still one request: attempts counts the tries, and failure_type keeps the failure of the last failed try even when a retry then succeeded, which is how "had to turn on Blind signing first" shows up. duration_ms runs from the request to its end, the time the user spent confirming on the device and on the retry prompt included. A request refused at once because the wallet was still talking to the Ledger is not sent. A multichain Ledger sends it for every purpose. A TON-only Ledger sends it for what it signs on its own screens — sign_transaction for each transaction and sign_proof for a TON Connect ton_proof — with attempts = 1, as those screens offer no Try again: they keep waiting for the device until it answers or the user closes them, and close on any failure.
 *
 */
export type LedgerRequestResultSchema = {
    eventName: string;
    purpose: LedgerRequestPurposeSchema;
    outcome: LedgerRequestOutcomeSchema;
    /**
     * Tries of the request, 1 when no try failed; every retry from the error prompt adds one.
     *
     */
    attempts: number;
    /**
     * Milliseconds from the request to its end.
     */
    duration_ms: number;
    failure_type?: LedgerFailureTypeSchema;
    ledger_app?: LedgerAppSchema;
    ledger_setting?: LedgerAppSettingSchema;
    /**
     * The status word the device answered with, for failure_type = device_error, invalid_payload or user_refused; absent otherwise.
     *
     */
    error_code?: number | null;
    ledger_model?: LedgerModelSchema;
    ledger_transport?: LedgerTransportSchema;
};

