/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { PerpsEntryPointSchema } from './PerpsEntryPointSchema';
/**
 * User entered the Perps section: the perps flow starts, on the Perps home screen or straight on a market page. Every entry sends it, the ones from outside the in-app placements with entry_point other, so each user with a later perps event has this first step. Moving around inside the section (home to a market, the search inside the section, history) does not send it again. access is what the app config (`/keys`, feature_access.perps.state) says about Perps in the user's region as the section is entered, whatever screen the entry opens: users with access = restricted are the ones the region stops (the top-up and the actions that open or grow a position show the sheet of perps_region_restricted_shown instead). With hidden the section does not open and nothing is sent. It is the state the entry reads: the Perps home screen re-reads the config, so the banner can appear after an entry sent as available, and a refusal of the Perps service for the region comes with access = available. iOS sends access from TK-7027; older versions and Android do not, so take shares over the events that have it. balance_bucket is the wallet's largest holding among the assets the Perps top-up can pay from, in US dollars at the price the app shows, as a range: the holding the top-up screen picks by default (perps_deposit_started.asset_balance_bucket). 0 is a wallet that holds none of them. Sent only where the app already has the wallet's balances and prices at the entry, without a request of its own: absent means not known, not 0.
 *
 */
export type PerpsSectionOpenedSchema = {
    eventName: string;
    entry_point: PerpsEntryPointSchema;
    /**
     * What the app config says about Perps in the user's region as the section is entered:
     *
     * - available: nothing is stopped
     * - restricted: the section opens, but the top-up and the actions that open or grow a position are stopped
     *
     */
    access?: 'available' | 'restricted';
    /**
     * True when the user's Perps account holds funds as the section is entered: a balance above zero or an open position; false when the account is empty or not created yet. Absent when the app does not know it yet at the entry (no account state loaded or kept from an earlier load). Tells a trader with money in Perps from a newcomer who has to top up before the first order.
     *
     */
    has_perps_balance?: boolean;
    balance_bucket?: BalanceBucketSchema;
};

