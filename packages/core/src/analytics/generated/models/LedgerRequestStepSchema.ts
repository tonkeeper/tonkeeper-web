/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * What the wallet was doing with the Ledger when the link dropped:
 *
 * - connect: finding the Ledger and setting up the Bluetooth or USB
 * link, Bluetooth pairing included
 * - open_app: opening or closing a Ledger app, or waiting for the user
 * to unlock the device or to finish what the device was busy with
 * - exchange: sending or reading what the user does not confirm on the
 * device — addresses, the parts of a transaction sent before the
 * device shows it
 * - confirm: the device shows the request and waits for the user to
 * approve or reject it
 *
 */
export type LedgerRequestStepSchema = 'connect' | 'open_app' | 'exchange' | 'confirm';
