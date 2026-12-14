/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Sent at most once per install, when the attribution service answered whether the install came from a campaign. The service is AppsFlyer (`provider = appsflyer`). Android and iOS send the event from the conversion data the AppsFlyer SDK returns on the first launch (or on a later one if the app closed before it answered), for organic and non-organic installs alike, with attribution_status saying which. The SDK hands the conversion data back on every launch; the app sends the first answer with a known af_status and nothing after it. Android debug builds send none, as AppsFlyer does not know their package; iOS debug builds of the App Store bundle send it, as AppsFlyer knows an iOS app by its App Store id (iOS Dev builds have no AppsFlyer app id and send none).
 * Join it to install_app on user_id for one row per install. Three states: attribution_status = non_organic (a campaign link brought the install), organic (AppsFlyer matched no campaign; a store link with its own referrer tags still shows up in install_app.referrer), and no install_attribution at all (AppsFlyer never answered, or a build without the listener: iOS before TK-7294). A campaign click that opens an app already installed is deeplink_open, not this event. A campaign link that brought the install also reaches the app on its first launch and is sent as deeplink_open with from = deferred_link (on Android for any campaign link; on iOS only for the `loyalty` link, as other campaign links open nothing on iOS yet): count the install here and the deferred click there, never the two together. Not sent for an install older than seven days (from the install time on Android, the first launch on iOS), which is a user updating into the first version with the listener rather than a new install.
 * The campaign travels in the shared utm_* fields and in campaign_id / campaign_name, set only on non_organic rows. AppsFlyer passes the utm_* of the clicked OneLink in its conversion data; when the link has none, its media_source / af_channel / campaign stand in for utm_source / utm_medium / utm_campaign. Group by utm_campaign and fall back to campaign_name for a campaign link created without utm.
 * Legacy providers: Branch and Linkrunner were piloted on Android and dropped in favour of AppsFlyer; both were removed from the app in November 2026. Their rows (a handful of test installs) carry `provider = branch` / `linkrunner`, the Linkrunner campaign or Branch link in campaign_id / campaign_name, and utm_* only when the link had them (Branch's ~channel / ~feature / ~campaign stood in when it had none).
 *
 */
export type InstallAttributionSchema = {
    eventName: string;
    /**
     * Whether the attribution service tied the install to a campaign — AppsFlyer's af_status (`Organic` / `Non-organic`). Always set when provider = appsflyer; absent on legacy Branch and Linkrunner rows, which were sent only for matched installs.
     */
    attribution_status?: 'organic' | 'non_organic';
    /**
     * The attribution service that matched the install. `appsflyer` is the one in use, sent by Android and iOS; `branch` and `linkrunner` are dropped pilots, from older Android builds only.
     */
    provider: 'appsflyer' | 'branch' | 'linkrunner';
    /**
     * The service's id of what the user clicked — the AppsFlyer campaign_id (the link's af_c_id); on legacy rows the Linkrunner campaign id or the Branch link id (~id). NULL when the service did not return one.
     */
    campaign_id?: string | null;
    /**
     * The service's name of the campaign — the AppsFlyer campaign; on legacy rows the Linkrunner campaign name or the Branch ~campaign. NULL when the service did not return one.
     */
    campaign_name?: string | null;
};

