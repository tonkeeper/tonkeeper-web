/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Why a Ledger request failed. A stable category of the client, not a
 * class name:
 *
 * - bluetooth_unavailable: the phone has no Bluetooth LE
 * - bluetooth_off: Bluetooth is turned off
 * - no_permission: the Bluetooth (nearby devices) permission is not granted
 * - device_not_found: the Ledger was not found nearby or over USB
 * - usb_not_connected: the request needed the USB cable and none is attached
 * - usb_access_denied: the user did not allow the app to use the USB device
 * - scan_unavailable: the system refused to start a Bluetooth scan
 * - pairing_refused: Bluetooth pairing with the Ledger was declined or failed
 * - pairing_lost: the phone and the Ledger no longer share a Bluetooth bond
 * - unsupported_device: the connected device does not expose the Ledger
 * interface the wallet talks to
 * - connection_lost: the link dropped in the middle of the request
 * - busy: the Ledger was still busy with another request
 * - device_locked: the Ledger is locked with its PIN
 * - request_expired: what was to be signed expired before the user confirmed
 * - timeout: the device did not answer in time
 * - app_not_installed: the Ledger app the request needs is not installed
 * (ledger_app says which)
 * - wrong_app_open: another app is open on the Ledger and could not be
 * closed
 * - user_refused: the user declined on the device
 * - setting_required: a setting of the Ledger app must be turned on
 * (ledger_app and ledger_setting say which)
 * - app_update_required: the Ledger app is older than the wallet supports
 * (ledger_app says which)
 * - invalid_payload: the device rejected the data it was sent
 * - address_mismatch: the Ledger holds a different wallet — another device
 * or another recovery phrase than the wallet was paired with
 * - unsupported: the operation cannot be signed on a Ledger
 * - device_error: the device answered with an error status (error_code)
 * - unexpected: any other failure
 *
 */
export type LedgerFailureTypeSchema = 'bluetooth_unavailable' | 'bluetooth_off' | 'no_permission' | 'device_not_found' | 'usb_not_connected' | 'usb_access_denied' | 'scan_unavailable' | 'pairing_refused' | 'pairing_lost' | 'unsupported_device' | 'connection_lost' | 'busy' | 'device_locked' | 'request_expired' | 'timeout' | 'app_not_installed' | 'wrong_app_open' | 'user_refused' | 'setting_required' | 'app_update_required' | 'invalid_payload' | 'address_mismatch' | 'unsupported' | 'device_error' | 'unexpected';
