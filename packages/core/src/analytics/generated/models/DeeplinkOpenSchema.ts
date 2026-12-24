/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { IsColdStartSchema } from './IsColdStartSchema';
/**
 * A link opened the app: a `tonkeeper://` / `ton://` app link, a universal `https://app.tonkeeper.com/...` link, or an AppsFlyer campaign link (OneLink: `keeper.onelink.me`, `go.tonkeeper.com`) — either launching the app or arriving while it was already running. Sent once per link, before the app routes it, so links the app cannot use are visible too (`link_type: unknown`); the one exception is an iOS deferred link with no utm of its own, whose screen opens at once and whose event follows the AppsFlyer conversion data, as `from` says. A campaign link is reported with the screen its `deep_link_value` names (none is `main`, a name the app does not know is `unknown`) and with its utm. A push tap is not counted here: it reports `push_click`, and links opened from inside the app (banners, stories, dapps) report their own placement events.
 *
 */
export type DeeplinkOpenSchema = {
    eventName: string;
    /**
     * How the link reached the app: `app_link` for a custom URL scheme (`tonkeeper://`, `ton://`, `tc://`), `universal_link` for an `https://` link resolved through the associated domain, a campaign link tapped with the app installed included. `deferred_link` is a campaign link tapped while the app was not installed: the store install carried it, and AppsFlyer hands it to the app on the first launch, so it always comes with `is_cold_start: true`. The event is sent when the link arrives (on iOS a deferred link with no utm of its own is sent once the AppsFlyer conversion data names its campaign, at most 15 s later, while its screen opens at once); with no wallet yet, the screen it names opens once the user creates or imports one. The same install also sends its own `install_attribution`: count the install there and the deferred click here, never the two together.
     *
     */
    from: 'app_link' | 'universal_link' | 'deferred_link';
    /**
     * What the link asks the app to open, taken from the parsed link. `main` is a bare link with no destination; `unknown` is a link the app could not parse, which is what a broken campaign link looks like. `perps` is the Perps section and the links into it (a market, its orders).
     *
     */
    link_type: 'transfer' | 'staking' | 'pool' | 'swap' | 'deposit' | 'withdraw' | 'action' | 'publish' | 'external_sign' | 'tonconnect' | 'wallet_connect' | 'dapp' | 'battery' | 'browser' | 'migration' | 'trading' | 'trade_asset' | 'story' | 'receive' | 'backup' | 'add_wallet' | 'main' | 'raffle' | 'perps' | 'unknown';
    is_cold_start: IsColdStartSchema;
};

