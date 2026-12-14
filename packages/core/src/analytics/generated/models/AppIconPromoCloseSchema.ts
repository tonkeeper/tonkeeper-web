/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Fired when the «Pick a new app icon» sheet closes, once per app_icon_promo_view; outcome says how. The sheet's click-through is outcome=try_it_now over app_icon_promo_view; whether the user then changed the icon is app_icon_set with from=promo. Sent by iOS.
 *
 */
export type AppIconPromoCloseSchema = {
    eventName: string;
    /**
     * How the sheet closed:
     *
     * - try_it_now: Try it now; Settings open with the App icon screen over them
     * - later: Later
     * - dismiss: the close button in the sheet's header, or a swipe down
     *
     */
    outcome: 'try_it_now' | 'later' | 'dismiss';
};

