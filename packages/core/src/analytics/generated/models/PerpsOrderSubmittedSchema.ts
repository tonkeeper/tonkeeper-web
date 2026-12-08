/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
/**
 * User confirmed an order that opens a perps position, and the app sent its request to the Perps service: sent once the request has gone out, also when the app could not confirm that it arrived. A failure before the send (preparing or signing the order, a cancelled passcode, an account that still needs activation) sends nothing. A retry after the app reports the order as not placed is a new attempt and sends it again once its request goes out. Only orders that open a position: changes to an open one (add, reduce, close, margin, take profit / stop loss) are not sent. The margin, and whether the order was filled or refused, come from the perps backend, joined on client_order_index. asset is the market, lighter/mainnet/market/{market_index}.
 *
 */
export type PerpsOrderSubmittedSchema = {
    eventName: string;
    /**
     * Direction of the position
     */
    side: 'long' | 'short';
    asset: AssetSchema;
    /**
     * Leverage the position is opened with, e.g. 20 for 20x
     */
    leverage: number;
    /**
     * - market: fills now at the market price
     * - limit: rests on the book until the price reaches the limit
     *
     */
    order_type: 'market' | 'limit';
    /**
     * Lighter client order index of the order that opens the position: chosen by the app and signed into the order, and the number the Perps service reports the venue's answers for that order under
     *
     */
    client_order_index: number;
};

