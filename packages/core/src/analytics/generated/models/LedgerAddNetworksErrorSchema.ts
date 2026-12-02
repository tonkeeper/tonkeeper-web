/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerFailureTypeSchema } from './LedgerFailureTypeSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
/**
 * Add networks failed and nothing was added. failure_type is set when the device failed; it is absent when the Ledger answered but the new addresses could not be saved (for example, the backend did not accept them), so such a failure has no ledger_request_result with a failure. A request the user closes in the app sends nothing.
 *
 */
export type LedgerAddNetworksErrorSchema = {
    eventName: string;
    failure_type?: LedgerFailureTypeSchema;
    ledger_model?: LedgerModelSchema;
};

