/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BackendCodeSchema } from './BackendCodeSchema';
import type { BatteryOfferedSchema } from './BatteryOfferedSchema';
import type { BatterySufficientSchema } from './BatterySufficientSchema';
import type { FeeAssetSchema } from './FeeAssetSchema';
import type { UrlSchema } from './UrlSchema';
/**
 * The app showed the user an error: a toast, a sheet, the failed state of a
 * confirmation, an inline field error or a full-screen error. One event per
 * error shown, fired where the error is handled (its typed value is in hand),
 * not in the UI component that renders text. An inline error fires on the
 * transition into the error state, not on every recalculation. When one error
 * is shown on two surfaces at once (a confirmation failure plus a toast), send
 * it once, with the surface the user acts on.
 *
 * `custom_error` stays a developer diagnostic channel; this event is only for
 * errors the user saw.
 *
 * Relation to the flow error events (`send_failed`, `swap_failed`,
 * `migrate_transaction_error`, `wallet_import_error`, `scan_error`,
 * `dapp_app_load_failed`, `op_terminal`): those report how an operation
 * ended; this event reports what the user was shown. One failure can send
 * both, so never add the two counts. Join them on `operation_id` when the
 * error came up inside a RED operation; an error shown before an operation
 * starts (an inline amount error, an insufficient-funds sheet) has only
 * this event.
 *
 * The deposit flow is the exception: `deposit_error` replaces this event
 * there. Send `deposit_error`, not both.
 *
 */
export type ErrorShownSchema = {
    eventName: string;
    /**
     * Product flow the error belongs to. ton_connect covers connect,
     * transaction and sign-data requests from TonConnect dapps;
     * wallet_connect covers WalletConnect and injected EVM dapp requests.
     * battery is the Battery top-up, not a transfer paid with charges.
     *
     */
    flow: 'transfer' | 'swap' | 'stake' | 'ton_connect' | 'wallet_connect' | 'battery' | 'perps' | 'migration' | 'dns' | 'multisig' | 'other';
    /**
     * Step where the error came up: input (amount, address or comment
     * validation before confirmation), quote (swap or perps quote), emulate
     * (fee calculation / emulation on the confirmation screen; web
     * "estimate"), sign, send (broadcast or relayer submission; the
     * `broadcast` stage of `op_terminal`), other (an error outside the
     * transaction lifecycle: a TonConnect or WalletConnect connection
     * request, or `flow` = other).
     *
     */
    stage: 'input' | 'quote' | 'emulate' | 'sign' | 'send' | 'other';
    /**
     * How the error was shown: toast, sheet (bottom sheet or dialog,
     * including insufficient-funds sheets), confirm_result (failed state of
     * the confirmation slider / result row / task status), inline (red text
     * or disabled button under an input), screen (full-screen error state).
     *
     */
    surface: 'toast' | 'sheet' | 'confirm_result' | 'inline' | 'screen';
    /**
     * Normalized error category, the same on every platform.
     * - insufficient_funds: the amount is more than the balance of the asset.
     * - insufficient_fee: the asset is there but the fee currency is not
     * (TON / TRX / native coin, or the gasless token for the fee).
     * - insufficient_battery: not enough Battery charges for the operation.
     * - amount_out_of_limits: below a minimum (dust, provider or perps
     * minimum) or above a maximum.
     * - quote_failed: no route / quote could not be obtained.
     * - quote_expired: the quote, prepared payload or relayer quote expired.
     * - fee_calculation_failed: emulation or fee estimation failed.
     * - sign_failed: signing failed (keystore, Ledger, Signer, Keystone).
     * - send_failed: the node, tonapi or relayer rejected the transaction.
     * - send_outcome_unknown: it may or may not have been sent.
     * - network: offline, timeout, no nodes, service unavailable.
     * - invalid_address: invalid or scam address, network mismatch.
     * - invalid_request: malformed dapp request or deeplink, expired request.
     * - unsupported: unsupported asset, chain or wallet kind.
     * - region_restricted: blocked in the user's region.
     * - rejected: a business rejection by a backend (perps, swap provider).
     * - unknown: anything not mapped yet; error_code says which.
     *
     */
    error_type: 'insufficient_funds' | 'insufficient_fee' | 'insufficient_battery' | 'amount_out_of_limits' | 'quote_failed' | 'quote_expired' | 'fee_calculation_failed' | 'sign_failed' | 'send_failed' | 'send_outcome_unknown' | 'network' | 'invalid_address' | 'invalid_request' | 'unsupported' | 'region_restricted' | 'rejected' | 'unknown';
    /**
     * Stable identifier of the client's own error, snake_case, compared
     * within a platform: iOS `<enum>.<case>` (e.g.
     * insufficient_funds_error.blockchain_fee), Android the error class or
     * the string resource name (e.g. confirmation_error_network), web the
     * i18n key or error.name (e.g. confirm_error_insufficient_balance_light).
     * Never the localized text, an amount or an address.
     *
     */
    error_code: string;
    backend_code?: BackendCodeSchema;
    asset?: AssetSchema;
    fee_asset?: FeeAssetSchema;
    battery_offered?: BatteryOfferedSchema;
    battery_sufficient?: BatterySufficientSchema;
    /**
     * operation_id of the op_attempt / op_terminal pair this error belongs
     * to, when the error came up inside a RED operation.
     *
     */
    operation_id?: string | null;
    /**
     * The backend catalog id of the dapp, as in `dapp_app_click.app_id`, for
     * ton_connect and wallet_connect errors of a dapp from the catalog.
     * Arbitrary websites have no app_id: use `dapp_url` for those.
     *
     */
    app_id?: string | null;
    dapp_url?: UrlSchema;
};

