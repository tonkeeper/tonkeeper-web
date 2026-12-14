/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * How the previous app process ended, as the system recorded it. Android only, Android 11 and newer (the system keeps no such record before that). Sent when a process comes to the foreground for the first time, about the latest recorded exit of the app's main process, and only if that exit has not been reported yet: at most one event per process, and none on the first launch after an install or when the system holds no newer record. A process started in the background (by a push) reports when the user opens it. Exits between two reports are not sent one by one, only the latest. Count events: each `process_exit` belongs to the process start that reports it, so the share is over process starts, not over app opens. Divide by cold launches (`screen_content_rendered` with `trigger = app_launch`), and note that a launch of a process started in the background (push) sends no `app_launch` screen event, so it is counted here but not there. `launch_app` is not a denominator: it repeats on every foreground.
 *
 */
export type ProcessExitSchema = {
    eventName: string;
    /**
     * The system's exit reason (`ApplicationExitInfo.getReason`):
     * - `low_memory` - the low memory killer took the process - `user_requested` - the user removed the app from recents or
     * force-stopped it
     * - `user_stopped` - the user of a multi-user device was stopped - `crash` - an unhandled exception - `crash_native` - a native crash - `anr` - the app was not responding - `signaled` - killed by a signal; on a device with
     * `lmk_report_supported = false` low memory kills land here too
     * - `exit_self` - the process ended itself - `excessive_resource_usage` - the system killed it for using too
     * much of a resource
     * - `dependency_died` - a process it depended on died - `initialization_failure` - it failed before starting - `permission_change` - a runtime permission was revoked - `package_updated` - the app was updated - `package_state_change` - a component of the app was disabled - `freezer` - killed while frozen in the background - `other` - another system kill - `unknown` - the system gave no reason, or a reason this app
     * version does not know
     *
     */
    reason: 'low_memory' | 'user_requested' | 'user_stopped' | 'crash' | 'crash_native' | 'anr' | 'signaled' | 'exit_self' | 'excessive_resource_usage' | 'dependency_died' | 'initialization_failure' | 'permission_change' | 'package_updated' | 'package_state_change' | 'freezer' | 'other' | 'unknown';
    /**
     * What the process was doing when it ended (`ApplicationExitInfo.getImportance`): `foreground` - on top (the screen may be off) or running a foreground service; `visible` - visible or perceptible but not on top; `service` - running a background service; `cached` - in the background, kept only to reopen faster; `other` - anything else.
     *
     */
    process_importance: 'foreground' | 'visible' | 'service' | 'cached' | 'other';
    /**
     * Memory the process held when the system last sampled it before the exit, resident set size in megabytes. Not sent when the system recorded none.
     *
     */
    rss_mb?: number;
    /**
     * Seconds from the moment the app last went to the background to this report: how long the user was away before this launch. Not sent when the app was on screen when the process ended (possible only with `process_importance` `foreground` or `visible`): that moment then predates the session. A `foreground` exit with the screen off or under a foreground service does carry it. Not sent until the app has gone to the background at least once on a version that sends this event.
     *
     */
    seconds_since_last_use?: number;
    /**
     * Whether this device reports low memory kills as `low_memory` (`ActivityManager.isLowMemoryKillReportSupported`). Where it is false, they are reported as `signaled`; compare `low_memory` shares only across devices where it is true.
     *
     */
    lmk_report_supported: boolean;
};

