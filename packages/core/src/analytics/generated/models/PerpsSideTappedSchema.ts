/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetSchema } from './AssetSchema';
import type { BalanceBucketSchema } from './BalanceBucketSchema';
import type { PerpsOrderSideSchema } from './PerpsOrderSideSchema';
/**
 * User tapped Long or Short on a Perps market page, before any order. Sent on each tap the page takes (it takes them once its market has loaded), whatever follows: the form that opens a position, the form telling that a top-up is needed (has_perps_balance = false), the region sheet (perps_region_restricted_shown with flow = trade), a toast that an earlier operation on the market is still pending, or nothing while an order form is still up. Count users or market openings, not taps. Only the buttons that open a position; changes to an open one are not sent. asset is the market, lighter/mainnet/market/{market_index}. perps_balance_bucket is the available balance of the Perps account (what the form can take as margin) in US dollars as the tap finds it, as a range rather than the exact amount; 0 when has_perps_balance = false, absent when has_perps_balance is absent.
 *
 */
export type PerpsSideTappedSchema = {
    eventName: string;
    side: PerpsOrderSideSchema;
    asset: AssetSchema;
    /**
     * True when the Perps account holds funds that can open a position as the button is tapped; false when it is empty, so the form asks for a top-up first. Absent when the account state is not loaded.
     *
     */
    has_perps_balance?: boolean;
    perps_balance_bucket?: BalanceBucketSchema;
};

