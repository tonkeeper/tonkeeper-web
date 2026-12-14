/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AppScreenSchema } from './AppScreenSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * How fast a screen shows content after the user action that opened it (first contentful paint). Sent once per opening of a screen, when the opening ends: fresh content is on screen, the load failed, the user left, the app went to the background, or 30 seconds passed. Every time is in milliseconds from that action on a monotonic clock, and a stage counts as shown at the first frame after its data reached the UI. On a cold launch (`trigger = app_launch`) the times count from the process start, and the time the user spent on the passcode screen is left out of all of them and reported in `paused_ms`. Prewarmed launches, launches that open onboarding, and launches whose own work took longer than 60 seconds are not sent. Sent by iOS from 26.10.04 and Android from 26.11.0; `screen = asset` from the releases with TK-7237 (iOS) and TK-7238 (Android).
 *
 */
export type ScreenContentRenderedSchema = {
    eventName: string;
    screen: AppScreenSchema;
    /**
     * The kind of asset on the asset screen, from the `asset_type` the
     * backend returns with the asset details. Set only for
     * `screen = asset`, once the kind is known; absent when the load
     * failed before any details reached the screen.
     *
     * - token: a crypto token or coin, including commodities and perpetuals
     * - stock: a tokenized stock
     * - etf: a tokenized ETF
     *
     */
    asset_kind?: 'token' | 'stock' | 'etf';
    wallet_mode: WalletModeSchema;
    /**
     * The kind of action the times count from. It names how the screen was
     * reached, not which control: a new button or entry point maps to one
     * of these values.
     *
     * - in_app: a transition inside the app, e.g. a tap on a tab, a button or a list row
     * - app_launch: a cold launch, counted from the process start
     * - deeplink: a deep link, a Live Activity tap, or a link that switched the tab
     * - push: a tap on a push notification
     * - auto: the app opened the screen itself, e.g. history after a send, swap or battery recharge
     *
     */
    trigger: 'in_app' | 'app_launch' | 'deeplink' | 'push' | 'auto';
    /**
     * How the opening ended:
     *
     * - fresh: content loaded from the network is on screen
     * - cached_only: the screen showed what it already had and needed no request, e.g. a tab reopened after it loaded
     * - failed: the load failed; `error_kind` says why and `cached_ms` whether cached content was on screen
     * - abandoned: the user left the screen, or the app went to the background, before fresh content
     * - timeout: none of the above within 30 seconds
     *
     */
    outcome: 'fresh' | 'cached_only' | 'failed' | 'abandoned' | 'timeout';
    /**
     * Why the load failed; set only when `outcome = failed`:
     *
     * - timeout: the request timed out
     * - offline: no connection
     * - network: another connection error
     * - server: the server answered with an error
     * - decode: the response could not be parsed
     * - unknown: the screen does not know the reason
     *
     */
    error_kind?: 'timeout' | 'offline' | 'network' | 'server' | 'decode' | 'unknown';
    /**
     * The screen had not been loaded before this opening.
     */
    is_first_open: boolean;
    /**
     * Cached content (from disk or memory) is on screen. Absent when the screen had nothing cached and showed a placeholder until the network answered.
     *
     */
    cached_ms?: number;
    /**
     * Content loaded from the network is on screen. Set when `outcome = fresh`.
     */
    fresh_ms?: number;
    /**
     * The screen's view was created (iOS `viewDidLoad`, Android `onCreate` / `onViewCreated`). Absent when it had been created before this opening.
     *
     */
    screen_created_ms?: number;
    /**
     * The screen is about to be shown (iOS `viewWillAppear`, Android `onStart`).
     *
     */
    screen_will_show_ms?: number;
    /**
     * The screen is shown (iOS `viewDidAppear`, at the end of its transition; Android `onResume`, once it is in the foreground). Absent when the opening ended before that.
     *
     */
    screen_shown_ms?: number;
    /**
     * Duration of the network request behind the fresh content, from its start to its answer. `fresh_ms` minus `request_ms` is the time spent before the request and on applying and drawing its result.
     *
     */
    request_ms?: number;
    /**
     * Steps of this screen, as `name:ms` pairs joined by `;`, each in milliseconds like the other times, e.g. `favorites_cached:305;favorites_fresh:640`. A cold launch carries its launch steps: `did_finish_launching`, `scene_connect`, `remote_config_loaded`, `root_start`, `passcode_shown`, `passcode_entered`, `main_start`.
     *
     */
    marks?: string;
    /**
     * Time the launch waited for the user on the passcode screen, left out of every other time. Set on `app_launch` only, when the passcode screen was shown.
     *
     */
    paused_ms?: number;
    /**
     * The passcode screen was shown during the launch. Set on `app_launch` only.
     *
     */
    had_passcode?: boolean;
    /**
     * The connection when the event was sent.
     */
    network_type: 'wifi' | 'cellular' | 'wired' | 'other' | 'none';
    /**
     * Low Power Mode is on.
     */
    is_low_power: boolean;
    /**
     * The device's thermal state when the event was sent.
     */
    thermal_state: 'nominal' | 'fair' | 'serious' | 'critical';
};

