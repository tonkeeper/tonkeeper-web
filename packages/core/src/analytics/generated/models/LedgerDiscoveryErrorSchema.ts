/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerAppSchema } from './LedgerAppSchema';
import type { LedgerDiscoverySourceSchema } from './LedgerDiscoverySourceSchema';
import type { LedgerFailureTypeSchema } from './LedgerFailureTypeSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
/**
 * An app of the Ledger was skipped while the wallet read the accounts of its apps, so the networks of that app are not added. Sent once for every skipped app each time the accounts are read; the apps that were read are ledger_apps on wallet_import_ledger_accounts_view and added_apps on ledger_add_networks_success. Reading addresses needs no app setting, so failure_type is app_not_installed, app_update_required or user_refused. The TON app is never skipped: a failure there stops the reading.
 *
 */
export type LedgerDiscoveryErrorSchema = {
    eventName: string;
    from: LedgerDiscoverySourceSchema;
    ledger_app: LedgerAppSchema;
    failure_type: LedgerFailureTypeSchema;
    ledger_model?: LedgerModelSchema;
};

