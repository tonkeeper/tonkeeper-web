/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * How a TON-only Ledger wallet became a multichain one:
 *
 * - tooltip: the tooltip on the main screen of the TON-only Ledger wallet
 * - settings: "Add networks from Ledger" in the settings of the TON-only
 * Ledger wallet
 * - import: the user paired the same Ledger account from Add Wallet, and
 * the new multichain wallet replaced its TON-only twin
 * - startup: a TON-only twin left over from an interrupted migration or
 * import was replaced at app start
 *
 */
export type LedgerMigrationSourceSchema = 'tooltip' | 'settings' | 'import' | 'startup';
