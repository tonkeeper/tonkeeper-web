/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User added a perps market to favorites. Favorites are kept on the device, shared by all wallets of the install, newest first; the Favorite perps section on the Perps main screen is hidden while there are none. A favorite that the market catalog does not return is hidden but kept. asset is the market, lighter/mainnet/market/{market_index}. iOS from TK-7280, Android from TK-7396.
 *
 */
export type PerpsFavoriteAddSchema = {
    eventName: string;
    /**
     * Where the favorite was added from:
     *
     * - asset_page: star button in the header of the Perps market page
     *
     */
    from: 'asset_page';
    asset: AssetSchema;
};

