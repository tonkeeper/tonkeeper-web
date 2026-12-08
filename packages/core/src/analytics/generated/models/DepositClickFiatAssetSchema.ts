/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AddFundsOptionSchema } from './AddFundsOptionSchema';
import type { AssetSchema } from './AssetSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
/**
 * User selected an asset on the "Choose asset" screen. On "Buy crypto": an asset picked in its asset picker.
 *
 */
export type DepositClickFiatAssetSchema = {
    eventName: string;
    from: RampSourceSchema;
    add_funds_option: AddFundsOptionSchema;
    deposit_screen?: DepositScreenSchema;
    buy_asset: AssetSchema;
};

