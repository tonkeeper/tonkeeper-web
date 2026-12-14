/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { BatteryFromSchema } from './BatteryFromSchema';
import type { BatteryPaymentMethodSchema } from './BatteryPaymentMethodSchema';
/**
 * The user taps the token row under "Pay with" on the Crypto tab of the Battery screen, or the token row of the iOS Charge screen; both open the token list. Sent on every tap. The tabs send battery_click_payment_method instead. iOS and Android only; web has no "Pay with".
 */
export type BatteryClickPayWithSchema = {
    eventName: string;
    from: BatteryFromSchema;
    payment_method: BatteryPaymentMethodSchema;
};

