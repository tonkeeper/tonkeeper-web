/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { BatteryFromSchema } from './BatteryFromSchema';
import type { BatteryMethodSourceSchema } from './BatteryMethodSourceSchema';
import type { BatteryPaymentMethodSchema } from './BatteryPaymentMethodSchema';
/**
 * The Battery screen shows its packs for the first time in an opening: the payment method is resolved and its packs are on screen. Once per opening; switching the method sends battery_click_payment_method, not this event. Together with battery_open it gives the method a user saw before deciding. iOS and Android only: web sends battery_open, battery_select and battery_success but has no "Pay with", so a web opening never reaches this event.
 */
export type BatteryViewPacksSchema = {
    eventName: string;
    from: BatteryFromSchema;
    payment_method: BatteryPaymentMethodSchema;
    method_source: BatteryMethodSourceSchema;
    /**
     * The coarse methods the user can pick on this opening, one value per kind, sorted: for example `gram,other_crypto,store,usdt`. `store` is absent when the store is unavailable (no Google Play services, no priced pack).
     */
    available_methods: Array<BatteryPaymentMethodSchema>;
};

