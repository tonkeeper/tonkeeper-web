/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddWalletSourceSchema } from './AddWalletSourceSchema';
import type { PairingExitReasonSchema } from './PairingExitReasonSchema';
import type { PairingLastStepSchema } from './PairingLastStepSchema';
import type { WalletModeSchema } from './WalletModeSchema';
import type { WalletSourceSchema } from './WalletSourceSchema';
/**
 * User finally dismisses a Signer, Keystone or Ledger pairing session without a successful import. Final dismissal can happen on the Ledger account picker after connection; backing out of Signer or Keystone import screens to the scanner keeps the same session and sends no exit. Send once per unsuccessful session, including leaving before an action; never send after success. If wallet persistence is already in flight, defer the exit until its outcome: a saved wallet emits success instead, while a failed save can emit wallet_import_error followed by one exit. Back navigation between steps, reconnects, retries, backgrounding, and round trips to Signer or Settings do not end the session. Record the furthest step reached without resetting it, and the most recently observed blocker that is still unresolved; clear each blocker once resolved, otherwise use the final dismissal reason (back or other). An error can also emit wallet_import_error; do not emit an exit for every error or retry. Direct Signer links that bypass the pairing screen send no pairing exit. Implemented on iOS (TK-6492) and Android (TK-6493). On Android the button that opens Signer closes the Signer screen and the session waits for the link Signer sends back; a session still waiting ends with other when another pairing starts, from the Add Wallet menu or another Signer link. The Signer and Keystone scanner closes after a scan, so leaving the import screen that follows sends the exit, and the exit does not wait for a save in flight.
 *
 */
export type WalletImportPairingExitSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    wallet_source: WalletSourceSchema;
    from: AddWalletSourceSchema;
    pairing_last_step: PairingLastStepSchema;
    pairing_exit_reason: PairingExitReasonSchema;
};

