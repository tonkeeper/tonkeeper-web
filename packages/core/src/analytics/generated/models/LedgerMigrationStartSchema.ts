/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerMigrationSourceSchema } from './LedgerMigrationSourceSchema';
/**
 * The user opened the migration of a TON-only Ledger wallet to a multichain one: the pairing screen that connects the same Ledger and reads the other apps' addresses. A migration does not send the wallet_import_* events.
 *
 */
export type LedgerMigrationStartSchema = {
    eventName: string;
    from: LedgerMigrationSourceSchema;
};

