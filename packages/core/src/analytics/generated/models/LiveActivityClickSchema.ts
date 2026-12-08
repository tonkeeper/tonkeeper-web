/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { IsColdStartSchema } from './IsColdStartSchema';
import type { LiveActivityOperationSchema } from './LiveActivityOperationSchema';
/**
 * iOS only. The user tapped a transaction Live Activity — on the Lock Screen or in the Dynamic Island — and it opened the transaction it shows. The tap does not go through the deep link parser, so it is not counted as `deeplink_open`. It carries `utm_source: tonkeeper`, `utm_medium: live_activity` and `utm_content: lock_screen` / `dynamic_island`, where it was tapped; the screens it opens report no source of their own. One activity is on screen at a time, so a tap belongs to the device's latest `live_activity_start`; repeated taps on it are the clicks after that start. Whether the app would have been opened anyway is not answerable from the tap: compare the cohorts split by the `ff_ios_live_activities_enabled` field, which only `launch_app` carries.
 *
 */
export type LiveActivityClickSchema = {
    eventName: string;
    operation: LiveActivityOperationSchema;
    /**
     * What the activity showed when tapped: `pending` — still in progress; `confirmed` / `failed` — the outcome; `dropped` — the network dropped the transaction; `unknown` — the outcome could not be determined, or the activity was started by an app version that did not report it.
     *
     */
    status: 'pending' | 'confirmed' | 'failed' | 'dropped' | 'unknown';
    is_cold_start: IsColdStartSchema;
};

