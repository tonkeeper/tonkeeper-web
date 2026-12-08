/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { LiveActivityOperationSchema } from './LiveActivityOperationSchema';
/**
 * iOS only. The transaction Live Activity on the Lock Screen and in the Dynamic Island started showing a transaction. Sent each time it starts showing one: when the system accepts a new activity, and when the activity moves on to the wallet's next transaction (a newer one takes it over, or the next pending one follows a settled one); `operation` is that transaction's. Only the active wallet's transactions are shown, and a new activity starts only while the app is in the foreground. Not sent when the user turned Live Activities off for the app (`launch_app.live_activities`) or when the feature flag is off. It counts shown transactions, the same unit `live_activity_click` counts taps on, so together they give the tap-through rate, also by `operation`. Flow drawn in `live-activity.md`.
 *
 */
export type LiveActivityStartSchema = {
    eventName: string;
    operation: LiveActivityOperationSchema;
};

