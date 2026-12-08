/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * User was sent to the external Wallet P2P flow. `add_funds_option` is the option the user came through: P2P picked as a payment method of "Buy with fiat" or on "Buy crypto" is `buy_with_fiat` on iOS and Android. Android versions before TK-5448 sent `buy_with_p2p_market` from the Add Funds payment method list; web still sends it there.
 *
 */
export type DepositContinueToP2pMarketSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
};

