/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Emitted once per user operation attempt. Use same operation_id in the corresponding op_terminal event.
 */
export type OpAttemptSchema = {
    eventName: string;
    /**
     * Unique id for this attempt; must match the op_terminal event for the same operation.
     */
    operation_id: string;
    /**
     * High-level product flow. wallet_connect: a request of a dapp connected
     * through WalletConnect or through the EVM provider the in-app browser
     * injects, confirmed on the multichain confirm screen. Android only for now.
     *
     */
    flow: 'transfer' | 'swap' | 'stake' | 'ton_connect' | 'wallet_connect';
    /**
     * Operation within the flow. transfer: emulate | send.
     * swap: quote | emulate | send. stake: stake | unstake.
     * ton_connect: connect_wallet | confirm_transaction.
     * wallet_connect: emulate | confirm_transaction.
     *
     */
    operation: 'emulate' | 'send' | 'quote' | 'stake' | 'unstake' | 'connect_wallet' | 'confirm_transaction';
    /**
     * Optional. Where the attempt originated (e.g. native_ui, tonconnect_local, tonconnect_remote).
     */
    attempt_source?: string;
    /**
     * Start time of the operation in milliseconds since Unix epoch.
     */
    started_at_ms: number;
    /**
     * Optional. Additional metadata in JSON format that may be relevant for debugging RED metrics,
     * e.g. network for send operation (ton, trc20, etc), provider name, fee payment method.
     *
     * An operation a Ledger signs (send, stake, unstake, confirm_transaction, and
     * connect_wallet with a ton_proof) of a Ledger wallet, TON-only or multichain, adds:
     * `wallet_source` = `ledger`; `chain`, the chain of the account that signs, as the
     * first segment of its Asset ID (`ton`, `eth`, `base`, `bsc`, `tron`, `btc`, `sol`, …);
     * and `ledger_model` (a LedgerModel value) when the app knows it — a multichain Ledger
     * wallet keeps the model it was paired with, a TON-only one is known once the app has
     * connected to its Ledger since it started. Other wallets add none of these keys, so
     * `wallet_source = ledger` splits the error rate of Ledger operations from the rest.
     * Android only for now.
     *
     */
    other_metadata?: string;
};

