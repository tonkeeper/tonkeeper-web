/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The QR scanner opened, before any code is read. When something outside the app opened it — on iOS the scan button of a widget — it carries that entry's `utm_*`; opened from inside the app, `utm_*` are NULL. The scanned link's own tags arrive later, on `scan_success`. Together with `scan_success` / `scan_error` it gives the share of opened scanners that end in an opened code.
 *
 */
export type ScanOpenSchema = {
    eventName: string;
};

