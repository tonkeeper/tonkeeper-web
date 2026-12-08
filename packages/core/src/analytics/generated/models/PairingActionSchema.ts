/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * First action in a pairing session: starting the Signer or Keystone camera after permission is granted, tapping the button to open Signer, or starting Ledger device search after transport permission is granted. On Android the multichain Ledger also sends device_search_started when its connection step first sees a USB cable, without a search. The session continues through subsequent import screens and returns from Signer or Settings; only final dismissal or import success ends it.
 *
 */
export type PairingActionSchema = 'camera_opened' | 'signer_app_opened' | 'device_search_started';
