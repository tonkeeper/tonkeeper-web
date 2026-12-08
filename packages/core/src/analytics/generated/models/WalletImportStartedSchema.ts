/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { PairingEntrySchema } from './PairingEntrySchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * User tapped "Import existing wallet", entering the import flow. wallet_source says which kind of account is being imported, matching wallet_import_success / wallet_import_error. For Signer, Keystone and Ledger it is sent on the tap of the pairing option in the Add Wallet menu, before the pairing screen; a multichain Ledger is wallet_mode = multi. pairing_entry identifies the pairing entry path when known; Signer deeplink and app QR scanner entries can bypass the menu and signer-scanned step. Moving a TON-only Ledger wallet to a multichain one is not an import and does not send it (ledger_migration_start).
 *
 */
export type WalletImportStartedSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    pairing_entry?: PairingEntrySchema;
};

