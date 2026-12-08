/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { PairingActionSchema } from './PairingActionSchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * First action in a Signer, Keystone or Ledger pairing session. Send once per session, on the first qualifying action only. The session lasts through subsequent import screens until successful import or final dismissal. Back navigation, camera restarts, retries, and round trips to Signer or Settings continue the same session. A fresh entry after dismissal starts a new one. It precedes the scanned or Ledger connected step when those steps occur; leaving without an action sends no action event. Direct Signer links that bypass the pairing screen send none. Implemented on iOS (TK-6492) and Android (TK-6493). On Android the Signer and Keystone scanners start the camera as the screen opens, so camera_opened comes first unless the camera permission is denied.
 *
 */
export type WalletImportPairingActionSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    pairing_action: PairingActionSchema;
};

