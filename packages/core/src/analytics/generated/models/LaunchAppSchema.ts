/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Sent every time the user opens the app. Besides the properties below, it carries one off-schema `ff_<remote key>` field per remote feature flag that is on, e.g. `ff_ios_live_activities_enabled` (`"true"` on iOS, `true` on Android); a flag that is off sends no field. No other event carries the flags: split devices into a flag's cohorts here, on app versions that ship the feature, and join other events by device.
 *
 */
export type LaunchAppSchema = {
    eventName: string;
    /**
     * The app theme selected by the user at launch.
     */
    theme?: 'dark' | 'light' | 'deep_blue' | 'system_light' | 'system_dark';
    /**
     * The app icon selected by the user at launch.
     */
    app_icon?: 'default' | 'accent' | 'dark' | 'light';
    /**
     * Number of wallets currently added in the app.
     */
    wallets_count?: number;
    /**
     * Push opt-in status at launch, read before anything can prompt for it: `granted` — a notification can be delivered, `denied` — refused or switched off, `not_requested` — the user has not been asked yet, `unsupported` — the surface cannot receive push at all.
     *
     */
    push_permission?: 'granted' | 'denied' | 'not_requested' | 'unsupported';
    /**
     * Number of wallets that get no push although the system allows it: with `push_permission = granted`, the wallets whose Push notifications toggle in the app's Settings → Notifications is off at launch; 0 otherwise (on Android also for `unsupported`). The toggle is per wallet: 3 wallets with one toggle off and push allowed send `wallets_count = 3`, `push_mismatch_wallets_count = 1`. A wallet whose toggle was never set counts as off, and so does a wallet push cannot be turned on for (on Android a testnet wallet or a multichain wallet without a TON account). Sent by iOS and Android; app versions released before it send no value: missing means unknown, not 0. The event repeats on every launch, so count devices by their latest `launch_app`.
     *
     */
    push_mismatch_wallets_count?: number;
    /**
     * iOS only. Whether the app may show Live Activities, read at launch: `enabled` — allowed, `disabled` — the user switched Live Activities off for the app in Settings, `unsupported` — the device or the iOS version cannot show them. Reports the system setting only; whether the feature itself is on is the `ff_ios_live_activities_enabled` field, present only when the flag is on.
     *
     */
    live_activities?: 'enabled' | 'disabled' | 'unsupported';
    /**
     * iOS, and Android from TK-7657. The app's widgets placed on the Home Screen and the Lock Screen at launch, one `<widget>:<family>` item per placed widget (values of `WidgetKind` and `WidgetFamily`); duplicates are meaningful: two identical widgets are two items. Empty when none is placed; absent when the system did not report them in time (iOS; Android always sends it). On Android the list also has the widgets on the lock screen (Hub mode), and each one's family comes from its current size, by the same rule as `widget_click`.
     *
     */
    widgets?: Array<string>;
};

