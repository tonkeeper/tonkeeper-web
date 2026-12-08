/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { ScanInputSchema } from './ScanInputSchema';
/**
 * The QR scanner read a code and the app opened what it points to: an address, a transfer, a TON Connect or WalletConnect request, a dapp or any other link the app handles. Sent once per read code; the same code read again while the scanner stays open is not reported again. It is the entry event of a scan: it carries the scanned link's own `utm_*` (e.g. a QR on a poster), not those of `scan_open`, and the flow the scan opens carries them on its events, next to its `from: qr_code`. NULL `utm_*` when the code carried none, as a bare address does. Flow drawn in `scanner.md`.
 *
 */
export type ScanSuccessSchema = {
    eventName: string;
    input: ScanInputSchema;
};

