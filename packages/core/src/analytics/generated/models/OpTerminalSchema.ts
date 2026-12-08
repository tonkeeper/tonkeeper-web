/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Emitted exactly once per operation when it completes (success, fail, or cancel). Must share operation_id with the corresponding op_attempt.
 */
export type OpTerminalSchema = {
    eventName: string;
    /**
     * Must match the op_attempt event for this operation.
     */
    operation_id: string;
    /**
     * High-level product flow.
     */
    flow: 'transfer' | 'swap' | 'stake' | 'ton_connect';
    /**
     * Operation within the flow.
     */
    operation: 'emulate' | 'send' | 'quote' | 'stake' | 'unstake' | 'connect_wallet' | 'confirm_transaction';
    /**
     * Terminal outcome of the operation.
     */
    outcome: 'success' | 'fail' | 'cancel';
    /**
     * Duration of the operation in milliseconds.
     */
    duration_ms: number;
    /**
     * End time in milliseconds since Unix epoch.
     */
    finished_at_ms: number;
    /**
     * Set when outcome is fail; error code if available. For an operation that ended on a Ledger, TON-only or multichain, the device's status word, also on a cancel declined on the device.
     */
    error_code?: number | null;
    /**
     * Set when outcome is fail; human-readable error message.
     */
    error_message?: string | null;
    /**
     * Set when outcome is fail; normalized error category for grouping. An operation that ended on a Ledger, TON-only or multichain, sets `ledger_` followed by the LedgerFailureType value (`ledger_device_locked`, `ledger_connection_lost`, `ledger_pairing_lost`, …), also on a cancel declined on the device (`ledger_user_refused`); a request closed in the app is a cancel with no error fields. A TON-only Ledger sheet that stays open after a Ledger failure for another try (a dapp transaction, the swap widget) reports the failure of its last try when the user closes it.
     */
    error_type?: string | null;
    /**
     * Set when outcome = {fail,cancel}. Stage where the operation ended. When outcome is fail, stage where failure occurred (e.g. emulate, broadcast).
     * When outcome is cancel, stage where user cancelled.
     *
     */
    stage?: string | null;
    /**
     * Optional. Additional metadata in JSON format that may be relevant for debugging RED metrics,
     * e.g. network for send operation (ton, trc20, etc), provider name, fee payment method.
     *
     * An operation a Ledger signs carries the Ledger keys of its op_attempt (`wallet_source`,
     * `chain`, `ledger_model`) here as well, also when it ended on the Ledger, and
     * `ledger_transport` (`bluetooth` / `usb`) once the wallet reached the Ledger during the
     * operation; `ledger_model` is then the model of the Ledger it reached. Android only for
     * now.
     *
     */
    other_metadata?: string;
};

