/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Fired when the App icon screen in Settings changes the app's icon, once the system has made the change: from a tile tap, or from Set icon on an icon's sheet. Not sent when the system refuses the change, for the icon already set, or for a locked icon, which the screen does not set. A user can change the icon many times: count users or changes. from says how the user opened the screen, so the «Pick a new app icon» sheet's conversion is app_icon_set from=promo over app_icon_promo_close outcome=try_it_now. Sent by iOS; Android, which has the same screen, can adopt it later.
 *
 */
export type AppIconSetSchema = {
    eventName: string;
    /**
     * The icon set, by its id in the multichain backend's GET /api/v1/app-icons (classic is the Old-School icon).
     *
     */
    icon: 'default' | 'mono' | 'pixel' | 'stars' | 'sunset' | 'gold' | 'breakout' | 'bull_run' | 'new_year' | 'testers' | 'classic';
    /**
     * How the user opened the App icon screen:
     *
     * - settings: the App icon row in Settings
     * - promo: Try it now on the «Pick a new app icon» sheet; a later visit from Settings is settings
     *
     */
    from: 'settings' | 'promo';
};

