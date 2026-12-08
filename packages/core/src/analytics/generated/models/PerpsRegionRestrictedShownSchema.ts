/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The app shows the user that Perps are not available in their region: the orange banner on the Perps home screen, or the sheet "Perps aren't available in your region" (it also names a VPN as a cause). A user stopped by the region opens the section and never reaches the top-up, so without this event they read as users who chose not to deposit. The banner (surface = banner, source = config, flow = home) replaces the balance card of the Perps home screen while the app config (`/keys`, feature_access.perps.state) says restricted. Sent once per opening of the home screen: when it appears with the banner, or when the config re-read by the screen (as it appears and when the app comes back to the foreground) turns restricted while it is on screen. Not sent again on a redraw or on coming back to the home screen from a market page. An entry that opens a market page directly has no home screen and sends no banner: perps_section_opened with access = restricted counts every restricted entry. The sheet (surface = sheet) is sent each time it is shown. By the config (source = config) it opens instead of what the user asked for: the banner's Learn more button (flow = learn_more), the top-up screen (flow = deposit; perps_deposit_started is then not sent), or an action that opens or grows a position: Long or Short, the retry of an open, editing a limit order, adding to a position, adding margin (flow = trade). Reducing or closing a position and a withdrawal stay available and send nothing. The restricted home screen has no deposit button (the banner takes the place of the balance card that holds it), and the forms that link to the top-up are themselves stopped as flow = trade, so source = config with flow = deposit is sent only when the config turns restricted while such a button or form is still on screen: expect almost none. By the Perps service (source = backend) it opens when the service refuses a request with region_restricted while the config says available: a quote of the top-up (on iOS also its payment on the confirmation), and the top-up closes (flow = deposit; this refusal is not sent as perps_deposit_failed), or a submitted order that opens a position or adds to one, or the change of a limit order (flow = trade; refusals that arrive while the sheet is up share that one sheet; iOS only, where a wallet_forbidden answer to these requests opens the same sheet and is sent the same way; Android does not read this refusal of a trade). The refused order sends no perps_order_submitted. Not sent when a refusal of the Perps service finds no settled screen to show the sheet on (a refused trade then shows a toast). Count users: one blocked user can send the banner and several sheets.
 *
 */
export type PerpsRegionRestrictedShownSchema = {
    eventName: string;
    /**
     * What is shown:
     *
     * - banner: the orange banner on the Perps home screen
     * - sheet: the sheet "Perps aren't available in your region"
     *
     */
    surface: 'banner' | 'sheet';
    /**
     * What says the region is restricted:
     *
     * - config: the app config, `/keys` feature_access.perps.state = restricted
     * - backend: the Perps service refused a request with region_restricted (iOS: also a trade refused with wallet_forbidden)
     *
     */
    source: 'config' | 'backend';
    /**
     * What the user was doing:
     *
     * - home: the Perps home screen is shown (the banner)
     * - deposit: opening the top-up screen, or a quote or the payment the Perps service refused on it
     * - trade: an action that opens or grows a position or edits a limit order, or such an order the Perps service refused
     * - learn_more: the Learn more button of the banner
     *
     */
    flow: 'home' | 'deposit' | 'trade' | 'learn_more';
};

