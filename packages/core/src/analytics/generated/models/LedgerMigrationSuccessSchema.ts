/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerMigrationSourceSchema } from './LedgerMigrationSourceSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
/**
 * A multichain Ledger wallet replaced a TON-only one: the TON-only wallet was removed and its selection and push notifications moved to the new wallet. from = tooltip / settings ends a ledger_migration_start; import and startup are replacements without the migration screens, see LedgerMigrationSource. The TON-only wallet is kept, and this event is not sent, while its push notifications cannot be turned off; it is replaced on a later start.
 *
 */
export type LedgerMigrationSuccessSchema = {
    eventName: string;
    from: LedgerMigrationSourceSchema;
    ledger_model?: LedgerModelSchema;
};

