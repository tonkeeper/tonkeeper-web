/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { LedgerAppSchema } from './LedgerAppSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * The accounts of a multichain Ledger were read and the account picker listed them, with their addresses in the networks of every app read from the device. ledger_apps is the apps whose addresses were read: an app that is not installed, is too old, or that the user declined on the device is skipped, its networks are not added, and it sends ledger_discovery_error instead. Sent each time the list renders, Load more included; a TON-only Ledger does not send it.
 *
 */
export type WalletImportLedgerAccountsViewSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    ledger_model?: LedgerModelSchema;
    /**
     * Apps on the Ledger whose addresses were read; always includes ton.
     */
    ledger_apps: Array<LedgerAppSchema>;
};

