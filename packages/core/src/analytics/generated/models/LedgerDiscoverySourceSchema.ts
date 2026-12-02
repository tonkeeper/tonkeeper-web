/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Why the wallet read the accounts of the Ledger's apps:
 *
 * - import: pairing a new Ledger from Add Wallet
 * - migration: moving a TON-only Ledger wallet to a multichain one
 * - repair: reconnecting a wallet to its Ledger after the device was
 * reset or replaced
 * - add_networks: Add networks on the Ledger device screen
 *
 */
export type LedgerDiscoverySourceSchema = 'import' | 'migration' | 'repair' | 'add_networks';
