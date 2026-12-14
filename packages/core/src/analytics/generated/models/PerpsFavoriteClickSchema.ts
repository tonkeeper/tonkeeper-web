/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User tapped a card in the Favorite perps section on the Perps main screen, which opens the market page. asset is the market, lighter/mainnet/market/{market_index}. iOS from TK-7280, Android from TK-7396.
 *
 */
export type PerpsFavoriteClickSchema = {
    eventName: string;
    asset: AssetSchema;
    /**
     * Zero-based index of the card among the cards shown in the Favorite perps section
     */
    position: number;
};

