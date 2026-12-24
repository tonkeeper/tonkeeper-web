/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { BatteryFromSchema } from './BatteryFromSchema';
import type { BatteryJettonSchema } from './BatteryJettonSchema';
import type { BatteryPackSizeSchema } from './BatteryPackSizeSchema';
import type { BatteryPaymentTypeSchema } from './BatteryPaymentTypeSchema';
import type { BatteryPromoSchema } from './BatteryPromoSchema';
/**
 * The purchase is credited to the battery. Same `from`, `type`, `size`, `promo` and `jetton` as the battery_select it follows. With `from = resend` there is no preceding battery_select. A cancelled store payment or a closed confirmation sends nothing.
 */
export type BatterySuccessSchema = {
    eventName: string;
    from: BatteryFromSchema;
    type: BatteryPaymentTypeSchema;
    size: BatteryPackSizeSchema;
    promo?: BatteryPromoSchema;
    jetton?: BatteryJettonSchema;
};

