/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { PerpsSourceScreenSchema } from './PerpsSourceScreenSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * User opened the screen that tops up the Perps balance (moves funds from the wallet into the perps account). Sent once per opening, as soon as the screen knows how many assets it can pay from: when its list of assets loads or fails to load, or, without eligible_assets_count, when the screen is closed first. Picking another source asset on that screen does not send it again. wallet_mode is the wallet the balance is topped up from. Perps opens only in the multichain interface, so it is multi, also for a TON wallet once Perps supports one: multi says the user works in the multichain interface, not which keys the wallet holds. source_screen is where the screen was opened from, as on perps_deposit_confirmed. asset is the asset the screen has picked when the event is sent: the listed asset with the largest balance in US dollars at the price the picker shows. With nothing above $0 the screen keeps its starting asset (iOS: USDC on Ethereum, or GRAM on TON for a wallet without an Ethereum address; Android: the first listed asset). A later pick of another asset does not send it again: the asset paid with is on perps_deposit_continue_clicked. asset_balance_bucket is the balance of that asset in US dollars at the price the picker shows, as a range rather than the exact amount, which could single out the wallet on chain; 0 when it holds none of it. asset and asset_balance_bucket are absent when the list failed to load or the screen was closed before it loaded, and asset_balance_bucket also when the asset has no price. balance_row_state (only with source_screen = open_position) is what the balance row of the form showed next to the Deposit that was tapped.
 *
 */
export type PerpsDepositStartedSchema = {
    eventName: string;
    /**
     * Only with source_screen = open_position: what the balance row of the form that opens a position showed when its Deposit was tapped. The row has one Deposit; its text changes with the amount. Absent when the row showed no text: the balance was still loading, or (iOS) the Perps account does not exist yet and no amount was entered:
     *
     * - balance: the available balance of the Perps account (no amount, or an amount the form accepts or refuses for another reason)
     * - below_minimum: the minimum margin, because the margin of the amount is under it (Android shows Deposit here only when the whole available balance is under the minimum, web never; iOS always)
     * - insufficient_balance: insufficient funds, because the margin of the amount is more than the available balance or the Perps account does not exist yet
     *
     */
    balance_row_state?: 'balance' | 'below_minimum' | 'insufficient_balance';
    wallet_mode: WalletModeSchema;
    /**
     * How many assets the wallet can top up from: the assets the asset picker of the screen lists whose balance is worth at least $1, the smallest deposit Lighter credits, at the price the picker shows (an asset without a price is not counted; routes whose fees raise the minimum still count). 0 means the wallet holds nothing the screen can pay from. Counted only from a list loaded for this opening: absent when the list failed to load (a list kept from an earlier load does not count) and when the screen was closed before it loaded.
     *
     */
    eligible_assets_count?: number;
    source_screen?: PerpsSourceScreenSchema;
    asset?: AssetSchema;
    asset_balance_bucket?: BalanceBucketSchema;
};

