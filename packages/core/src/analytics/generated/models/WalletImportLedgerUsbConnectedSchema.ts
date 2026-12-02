/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * A multichain Ledger the user picked connected over a USB cable during import — the counterpart of wallet_import_ledger_bluetooth_connected, and the only way Nano S and Nano S Plus connect. Sent for each Ledger the user picks, once it connects.
 *
 */
export type WalletImportLedgerUsbConnectedSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    ledger_model?: LedgerModelSchema;
};

