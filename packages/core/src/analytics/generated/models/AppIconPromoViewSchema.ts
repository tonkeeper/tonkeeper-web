/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Fired when the «Pick a new app icon» sheet shows. The sheet offers the App icon screen in Settings. It shows at a launch, once per install (a reinstall shows it again), while the App icon screen is available and the device can change the app's icon. It comes last of the launch: after the boot configuration's stories, and only if neither the raffle's launch story nor a deeplink, a push, a widget or a Live Activity tap took the screen, over the wallet screen with nothing open on it. A launch it does not fit in leaves it to a later launch. A raffle launch story that arrives while the sheet is up waits until it closes. Each view is followed by one app_icon_promo_close, unless the app is killed while the sheet is up. Sent by iOS; Android has no such sheet.
 *
 */
export type AppIconPromoViewSchema = {
    eventName: string;
};

