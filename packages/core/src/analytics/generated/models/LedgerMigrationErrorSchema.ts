/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerFailureTypeSchema } from './LedgerFailureTypeSchema';
import type { LedgerMigrationSourceSchema } from './LedgerMigrationSourceSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
/**
 * A migration attempt failed and the pairing screen went back to the device search, where the user can try again. failure_type = address_mismatch is a Ledger that does not hold the wallet — another device or another recovery phrase. A user who leaves the screen sends nothing.
 *
 */
export type LedgerMigrationErrorSchema = {
    eventName: string;
    from: LedgerMigrationSourceSchema;
    failure_type: LedgerFailureTypeSchema;
    ledger_model?: LedgerModelSchema;
};

