/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * User opened the screen that tops up the Perps balance (moves funds from the wallet into the perps account). Sent once per opening, as soon as the screen knows how many assets it can pay from: when its list of assets loads or fails to load, or, without eligible_assets_count, when the screen is closed first. Picking another source asset on that screen does not send it again. wallet_mode is the wallet the balance is topped up from: multi for a multichain wallet, single for a TON wallet once Perps supports one.
 *
 */
export type PerpsDepositStartedSchema = {
    eventName: string;
    wallet_mode: WalletModeSchema;
    /**
     * How many assets the wallet can top up from: the assets the asset picker of the screen lists whose balance is worth at least $1, the smallest deposit Lighter credits, at the price the picker shows (an asset without a price is not counted; routes whose fees raise the minimum still count). 0 means the wallet holds nothing the screen can pay from. Counted only from a list loaded for this opening: absent when the list failed to load (a list kept from an earlier load does not count) and when the screen was closed before it loaded.
     *
     */
    eligible_assets_count?: number;
};

