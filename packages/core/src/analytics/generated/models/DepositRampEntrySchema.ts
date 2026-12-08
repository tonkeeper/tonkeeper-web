/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * A deposit entry routed to a buying screen, sent once per entry at the point where the app picks the screen, before it opens it. `deposit_screen` is the screen the route takes: `buy_crypto` when it opens the native onramp's "Buy crypto", `add_funds` when it opens Add Funds or, for an entry that goes to fiat buying directly, the fiat flow of Add Funds. The direct entries (with an asset, such as the Buy button of a token's screen) are included and keep their own `from`. An entry from the wallet screen is a choice of route only: the user may go on to Receive on Add Funds instead of buying. Not sent again on rotation, on a return from a picker or on a redraw of the screen. It is the entry of both screens counted the same way, so compare the two on it, on `wallet_mode = multi` (only a multichain wallet's entry can open "Buy crypto"); deposit_started keeps its meaning (Add Funds or "Buy crypto" opened) and is still sent. The event names no feature flag or experiment: the screen taken is the route.
 *
 */
export type DepositRampEntrySchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    deposit_screen: DepositScreenSchema;
};

