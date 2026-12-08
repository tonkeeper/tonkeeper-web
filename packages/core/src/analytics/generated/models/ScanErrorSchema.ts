/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { ScanInputSchema } from './ScanInputSchema';
/**
 * The QR scanner read a code it could not open. Sent once per read code, like `scan_success`; repeats of the same code while the scanner stays open are not reported again.
 *
 */
export type ScanErrorSchema = {
    eventName: string;
    input: ScanInputSchema;
    /**
     * Why the code was not opened: `no_code` — the picked image holds no readable QR code; `invalid_link` — a code was read, but it is neither an address nor a link the app handles; `unsupported_here` — a valid link this scanner does not accept, e.g. a transfer link in the scanner opened to connect a dapp.
     *
     */
    error_type: 'no_code' | 'invalid_link' | 'unsupported_here';
};

