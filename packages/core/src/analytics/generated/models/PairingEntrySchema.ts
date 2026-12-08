/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Entry into Signer, Keystone or Ledger pairing: the Add Wallet menu, an external deeplink, or the app's own QR scanner. Set on start and success when known; absent on other imports or older clients. Capture it once at session entry: returning from Signer into an existing menu-started session preserves menu and emits no second import start.
 *
 */
export type PairingEntrySchema = 'menu' | 'deeplink' | 'app_qr_scanner';
