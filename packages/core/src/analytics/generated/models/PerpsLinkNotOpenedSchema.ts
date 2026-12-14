/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * A Perps link, `/perps…` or `story/perps`, ends without the Perps section or the Perps story. Before it gives up the app waits, with no time limit, for what is still at its default on a cold start: the fetch of its Perps rollout flag and the app config download (`/keys`) that carries the user's country. A `/perps…` link waits with no loader and leaves the user on the wallet home screen (before any wallet exists, on the screen they are on); a `story/perps` link keeps its loading indicator during the wait and shows a "Failed" toast when nothing opens. With reason = story_unavailable Perps is on but the story could not be loaded: a `/perps…` link then shows the "Failed" toast too. A link opened before any wallet exists is sent then, unless the app keeps it until a wallet is created (attribution links): such a link is sent once, when it is retried with the new wallet. A `story/perps` link opened before any wallet exists and not kept is dropped: it opens nothing and sends nothing. Sent once per link. A link the app drops opens nothing and sends nothing: a Perps link (`/perps…` or `story/perps`) that a newer link from outside the app or a QR scan replaced during the wait (a newer story link the app dropped, an invalid link or a push does not count), a link kept for a wallet that a newer link from outside the app or a QR scan replaced, a `story/perps` link that arrives while any story link is loading, a `/perps…` link that arrives while another `/perps…` link is loading the Perps story, and a wait cut short because the app's main screen closed. Android from TK-7134; iOS can adopt it later.
 *
 */
export type PerpsLinkNotOpenedSchema = {
    eventName: string;
    /**
     * Why the link opened nothing:
     *
     * - flag_off: the app's Perps rollout flag is off for this install: its fetch says so, or the fetch failed and the value fetched before says so
     * - flag_unavailable: the flag was never fetched on this install and its fetch failed: the app does not know whether Perps is on
     * - hidden: `/keys` feature_access.perps.state is hidden after a fresh download
     * - config_unavailable: the config download failed and the kept config says hidden
     * - story_unavailable: Perps is on, and the Perps story could not be loaded: the agreement story a `/perps…` link needs while the terms are not accepted, or the story a `story/perps` link opens
     *
     */
    reason: 'flag_off' | 'flag_unavailable' | 'hidden' | 'config_unavailable' | 'story_unavailable';
    /**
     * What brought the link:
     *
     * - push: a tap on a push
     * - link: any other link: from outside the app, a QR scan, a story button, an in-app link
     *
     */
    from: 'push' | 'link';
};

