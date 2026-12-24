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
 * The app tells the user that an order that opens a perps position was not placed, or learns that it opened only part of the position. Sent once per attempt, when the app knows the outcome, at one of three stages (stage). prepare: before the order itself was signed and sent; the app's own review refuses the order (the price moved, too little free margin, a liquidation risk, a halted market), a read it needs fails (no connection, the Perps service is unavailable), or the nonce, signing, the integrator approval or the account activation fails. send: the Perps service received the request and refused it with a details.reason. venue: the venue accepted the order, then cancelled it, with nothing or only part of it filled (fill says which); a partial fill is sent even when the app shows no message for it. A send the app cannot confirm (no answer, a timeout, a 5xx; the app shows that the status is unknown) sends nothing until the outcome is read: a refusal or a cancel read later is sent with its stage, an order that filled sends nothing. A cancelled passcode sends nothing. A refusal for the region sends perps_region_restricted_shown with source = backend instead. A limit order that rests on the book is not a failure. Stages send and venue follow a perps_order_submitted with the same client_order_index; prepare has none. A retry is a new attempt with its own client_order_index. Only orders that open a position, as for perps_order_submitted. asset is the market, lighter/mainnet/market/{market_index}.
 *
 */
export type PerpsOrderFailedSchema = {
    eventName: string;
    side: PerpsOrderSideSchema;
    asset: AssetSchema;
    leverage: PerpsOrderLeverageSchema;
    order_type: PerpsOrderTypeSchema;
    client_order_index?: PerpsClientOrderIndexSchema;
    max_selected: PerpsMaxSelectedSchema;
    /**
     * True when the order was sent with a take profit or a stop loss attached to it
     *
     */
    tp_sl_attached: boolean;
    /**
     * Where the attempt failed:
     *
     * - prepare: before the order itself was signed and sent; no perps_order_submitted
     * - send: the Perps service received the request and refused it
     * - venue: the venue accepted the order, then cancelled it
     *
     */
    stage: 'prepare' | 'send' | 'venue';
    /**
     * Why, as the app learned it. With stage = prepare:
     *
     * - price_changed: the price moved since the order was prepared; the inputs are stale
     * - insufficient_margin: the app's own review finds too little free margin for the order
     * - liquidation_risk: the order would be liquidated at once
     * - invalid_amount: the amount is under the venue minimum or otherwise not valid
     * - market_unavailable: the market is halted or not tradable
     * - operation_in_progress: another operation of the account is still running
     * - network_error: a read the order needs got no answer: no connection or a timeout
     * - service_unavailable: a read the order needs got a 5xx or retryable answer
     * - signing_failed: reading the nonce, building or signing the order failed
     * - activation_failed: the account activation or the integrator approval sent before the order failed
     *
     * With stage = send, the Perps service's details.reason:
     *
     * - insufficient_funds: too little free margin or balance for the order
     * - resign_required: the venue refused the nonce or the signature
     * - integrator_not_approved: the integrator fee is not approved or the approval expired
     * - account_blocked: the venue blocked the account
     * - trading_paused: the Perps service has stopped all new positions
     * - invalid_transaction: the signed order was not accepted (amount under the venue minimum, wrong leverage, …)
     * - no_ro_token: the account has no read-only token yet
     * - lighter_rejected: the venue refused it for a reason the Perps service does not name
     *
     * With stage = venue, the venue's reason for the cancel, once the Perps service reports it; a reason not listed here is sent as other:
     *
     * - margin_not_allowed: filling more would breach the margin requirement
     * - too_much_slippage: the price moved past the order's slippage limit
     * - not_enough_liquidity: the book had too little on the other side
     * - position_not_allowed: the venue does not allow this position
     * - self_trade: the order would have matched the account's own order
     * - expired: the order expired before it filled
     * - invalid_balance: the account balance did not allow the order
     * - post_only: the order was post-only and would have filled at once (the apps send no post-only orders)
     * - reduce_only: the order was reduce-only and would have increased the position (an order that opens a position is not reduce-only)
     * - oco: the venue cancelled it as one order of a one-cancels-other pair (not expected here: the apps report only the order that opens a position)
     * - child: the venue cancelled it as a child of another order (not expected here: the apps report only the order that opens a position)
     * - liquidation: the venue cancelled it when it liquidated the account
     * - canceled: the order was cancelled and the Perps service gives no reason
     *
     * With any stage:
     *
     * - other: a reason not listed here
     *
     */
    error_type: 'price_changed' | 'insufficient_margin' | 'liquidation_risk' | 'invalid_amount' | 'market_unavailable' | 'operation_in_progress' | 'network_error' | 'service_unavailable' | 'signing_failed' | 'activation_failed' | 'insufficient_funds' | 'resign_required' | 'integrator_not_approved' | 'account_blocked' | 'trading_paused' | 'invalid_transaction' | 'no_ro_token' | 'lighter_rejected' | 'margin_not_allowed' | 'too_much_slippage' | 'not_enough_liquidity' | 'position_not_allowed' | 'self_trade' | 'expired' | 'invalid_balance' | 'post_only' | 'reduce_only' | 'oco' | 'child' | 'liquidation' | 'canceled' | 'other';
    /**
     * With stage = venue, how much of the order filled before the cancel:
     *
     * - none: nothing; no position was opened or added to
     * - partial: part of it; a position was opened, smaller than the user asked for
     *
     * Absent with stage = prepare and send, which fill nothing.
     *
     */
    fill?: 'none' | 'partial';
};

