/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerAppSchema } from './LedgerAppSchema';
import type { LedgerAppStateSchema } from './LedgerAppStateSchema';
import type { LedgerModelSchema } from './LedgerModelSchema';
import type { LedgerRequestPurposeSchema } from './LedgerRequestPurposeSchema';
import type { LedgerRequestStepSchema } from './LedgerRequestStepSchema';
import type { LedgerTransportSchema } from './LedgerTransportSchema';
/**
 * The link to the Ledger, over Bluetooth or USB, dropped while a request to it was running. Sent once per drop. The drop a Ledger makes on its own when it opens or closes an app is not one: it is a ledger_reconnect with reason = app_switch. After the drop the wallet either connects again on its own — ledger_reconnect with reason = connection_lost — or the try of the request fails with failure_type = connection_lost. step, connected_ms and app_state tell where it happens: at the device's confirmation screen, minutes after the link came up, with the phone screen locked, say. A multichain Ledger sends it for every purpose, a TON-only Ledger for what it signs. The TON-only Ledger screens reconnect after any drop, so each of their drops is followed by a ledger_reconnect.
 *
 */
export type LedgerConnectionLostSchema = {
    eventName: string;
    purpose: LedgerRequestPurposeSchema;
    step: LedgerRequestStepSchema;
    /**
     * Milliseconds from the moment the link came up to the drop. Absent when the link dropped while it was being set up (step = connect).
     *
     */
    connected_ms?: number;
    app_state: LedgerAppStateSchema;
    ledger_app?: LedgerAppSchema;
    ledger_model?: LedgerModelSchema;
    ledger_transport?: LedgerTransportSchema;
};

