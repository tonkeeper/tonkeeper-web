/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User removed a perps market from favorites. One event per removed market. asset is the market, lighter/mainnet/market/{market_index}. iOS from TK-7280, Android from TK-7396.
 *
 */
export type PerpsFavoriteRemoveSchema = {
    eventName: string;
    /**
     * Where the favorite was removed from:
     *
     * - asset_page: filled star in the header of the Perps market page
     * - favorites_section: crossed out in the "Edit favorite perps" mode of the Favorite perps section on the Perps main screen and committed on Done; nothing is sent if the user leaves the screen without Done
     *
     */
    from: 'asset_page' | 'favorites_section';
    asset: AssetSchema;
};

