/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * A Perps screen failed to load its data and shows its load error (with Retry) instead of it. Sent each time the screen switches to this error, e.g. again after a Retry that fails. A refresh that fails after the screen has loaded, the chart failing on its own and an unknown market are not sent. screen says which: the market page (asset is the market, lighter/mainnet/market/{market_index}), the Perps home (the account or its balance did not load), the market list or the search inside the section. Versions that do not send screen report only the market page.
 *
 */
export type PerpsTradingDataErrorSchema = {
    eventName: string;
    asset?: AssetSchema;
    /**
     * The screen that shows the load error:
     *
     * - market: a market page; asset is the market
     * - home: the Perps home screen
     * - markets: the list of markets
     * - search: the search inside the Perps section
     *
     */
    screen?: 'market' | 'home' | 'markets' | 'search';
};

