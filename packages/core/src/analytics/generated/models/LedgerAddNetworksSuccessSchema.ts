/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerAppSchema } from './LedgerAppSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
/**
 * Add networks finished. added_apps lists the apps whose networks were added; it is empty when the Ledger had no app the wallet was missing.
 *
 */
export type LedgerAddNetworksSuccessSchema = {
    eventName: string;
    /**
     * Apps whose networks were added to the wallet.
     */
    added_apps: Array<LedgerAppSchema>;
    ledger_model?: LedgerModelSchema;
};

