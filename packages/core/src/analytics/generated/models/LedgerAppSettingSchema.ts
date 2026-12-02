/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * A setting of a Ledger app a request needed turned on:
 *
 * - blind_signing: Blind signing in the TON, Ethereum or Solana app —
 * what the device cannot show in a readable form is signed by its hash
 * - raw_messages: Raw messages in the Ethereum app, for EIP-712 data the
 * device has no readable form for
 * - data_allowed: Allow data in the TRON app
 * - custom_contracts: Custom contracts in the TRON app
 * - sign_by_hash: Sign by hash in the TRON app
 *
 */
export type LedgerAppSettingSchema = 'blind_signing' | 'raw_messages' | 'data_allowed' | 'custom_contracts' | 'sign_by_hash';
