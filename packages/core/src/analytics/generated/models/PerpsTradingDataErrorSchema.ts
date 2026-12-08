/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * The market data of a perps asset page failed to load, and the page shows its load error (with Retry) instead of the market. Sent each time the page switches to this error, e.g. again after a Retry that fails. A refresh that fails after the page has loaded, the chart failing on its own and an unknown market are not sent. asset is the market, lighter/mainnet/market/{market_index}.
 *
 */
export type PerpsTradingDataErrorSchema = {
    eventName: string;
    asset: AssetSchema;
};

