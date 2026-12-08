/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { LedgerTransportSchema } from './LedgerTransportSchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * A Ledger is discovered by the import search, before connection. Send once per discovered device per pairing session, even if search reports it repeatedly or reconnects; another device or a new session after final dismissal can send again. Back navigation and subsequent import screens do not reset discovery deduplication. Device identifiers are used only locally for deduplication and are not sent. Implemented on iOS (TK-6492) over Bluetooth and on Android (TK-6493) over Bluetooth and USB. Discovery does not imply wallet_import_ledger_bluetooth_connected or wallet_import_ledger_usb_connected will follow.
 *
 */
export type WalletImportLedgerDeviceFoundSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    ledger_transport: LedgerTransportSchema;
    ledger_model?: LedgerModelSchema;
};

