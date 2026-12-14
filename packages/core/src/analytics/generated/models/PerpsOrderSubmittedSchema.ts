/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { PerpsClientOrderIndexSchema } from './PerpsClientOrderIndexSchema';
import type { PerpsMaxSelectedSchema } from './PerpsMaxSelectedSchema';
import type { PerpsOrderLeverageSchema } from './PerpsOrderLeverageSchema';
import type { PerpsOrderSideSchema } from './PerpsOrderSideSchema';
import type { PerpsOrderTypeSchema } from './PerpsOrderTypeSchema';
/**
 * User confirmed an order that opens a perps position, and the app sent its request to the Perps service: sent once the request has gone out, also when the app could not confirm that it arrived. A failure before the send (preparing or signing the order, a cancelled passcode, an account that still needs activation) sends nothing. A retry after the app reports the order as not placed is a new attempt and sends it again once its request goes out. Only orders that open a position: changes to an open one (add, reduce, close, margin, take profit / stop loss) are not sent. The margin, and whether the order was filled or refused, come from the perps backend, joined on client_order_index. asset is the market, lighter/mainnet/market/{market_index}.
 *
 */
export type PerpsOrderSubmittedSchema = {
    eventName: string;
    side: PerpsOrderSideSchema;
    asset: AssetSchema;
    leverage: PerpsOrderLeverageSchema;
    order_type: PerpsOrderTypeSchema;
    client_order_index: PerpsClientOrderIndexSchema;
    max_selected?: PerpsMaxSelectedSchema;
};

