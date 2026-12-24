/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { AssetChainSchema } from './AssetChainSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * The Receive screen is shown: in a multichain wallet the list of the wallet's chains with one address each, or the QR of one chain when the screen opens for one token. Sent once per opening, from every entry (Add Funds, Buy crypto, the wallet's address, a token page, history, a deep link, a top-up for fees); `from` says which. Picking a chain in the list sends deposit_receive_action with action = open_qr, not this event. In a TON wallet the screen has TON and TRC20 tabs. On iOS a tab switch sends this event again with the new `network`. Android sends nothing on a tab switch. Android sends one event per opening with `network = ton`, also when the screen opens on the TRC20 tab or for a TRC20 token.
 *
 */
export type DepositViewReceiveTokensSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
    network?: AssetChainSchema;
};

