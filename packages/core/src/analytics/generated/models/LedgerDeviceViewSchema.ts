/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LedgerDeviceSourceSchema } from './LedgerDeviceSourceSchema';
/**
 * The Ledger device screen of a multichain Ledger wallet opened: the connection status and check, Add networks, the addresses to verify, and the recent requests. from tells which entry point it was, the connection indicator in the wallet header among them.
 *
 */
export type LedgerDeviceViewSchema = {
    eventName: string;
    from: LedgerDeviceSourceSchema;
};

