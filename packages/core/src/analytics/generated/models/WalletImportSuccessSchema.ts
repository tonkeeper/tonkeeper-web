/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { PairingEntrySchema } from './PairingEntrySchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * User imported an existing wallet successfully. pairing_entry records the pairing entry path when known; Signer deeplink and app QR scanner entries can reach success without wallet_import_signer_scanned.
 *
 */
export type WalletImportSuccessSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    pairing_entry?: PairingEntrySchema;
    ledger_model?: LedgerModelSchema;
};

