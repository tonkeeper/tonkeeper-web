/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { PerpsEntryPointSchema } from './PerpsEntryPointSchema';
/**
 * A Perps market page is opened. Sent once per opening, whatever opened it: a market on the Perps home or in the market list, a search result, a favorite card (perps_favorite_click is sent too), an open position or a limit order, or an entry that opens the market straight away (from = entry, with the entry_point of the perps_section_opened sent just before it). Coming back to the page from a screen it opened (the order form, the top-up, the history) does not send it again. A page whose market data then fails to load sends it too, followed by perps_trading_data_error. asset is the market, lighter/mainnet/market/{market_index}.
 *
 */
export type PerpsMarketOpenedSchema = {
    eventName: string;
    asset: AssetSchema;
    /**
     * What opened the market page:
     *
     * - home: a market on the Perps home screen
     * - markets: the list of markets
     * - search: a result of the search inside the Perps section
     * - favorite: a card in the Favorite perps section
     * - position: an open position or a limit order
     * - entry: an entry into the section that opens this market directly (from the wallet main screen, an asset page, the Trading catalog, a link)
     * - other: anywhere else
     *
     */
    from: 'home' | 'markets' | 'search' | 'favorite' | 'position' | 'entry' | 'other';
    entry_point?: PerpsEntryPointSchema;
};

