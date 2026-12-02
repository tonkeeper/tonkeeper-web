/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * What the wallet asked the Ledger to do:
 *
 * - connect: a connection check — Check on the Ledger device screen, or
 * reconnecting a wallet to its Ledger after the device was reset or
 * replaced
 * - import_accounts: reading the accounts and their addresses from every
 * app while pairing a Ledger or moving a TON-only Ledger wallet
 * - add_accounts: reading the addresses of apps installed on the Ledger
 * after pairing (Add networks)
 * - verify_address: showing a receive address on the Ledger to compare
 * it with the one in the app
 * - sign_transaction: signing a transaction the wallet broadcasts (send,
 * swap, staking, a dapp transaction)
 * - sign_message: signing a message or a dapp payload the wallet does not
 * broadcast itself (personal_sign, EIP-712, a TRON message, a Solana
 * transaction a dapp sends on its own)
 * - sign_proof: a TON Connect ton_proof
 * - create_wallet: confirming the new wallet on the Ledger at the end of
 * pairing, which derives the key the wallet registers with the backend
 *
 */
export type LedgerRequestPurposeSchema = 'connect' | 'import_accounts' | 'add_accounts' | 'verify_address' | 'sign_transaction' | 'sign_message' | 'sign_proof' | 'create_wallet';
