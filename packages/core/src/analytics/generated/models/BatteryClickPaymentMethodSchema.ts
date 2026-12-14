/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { BatteryFromSchema } from './BatteryFromSchema';
import type { BatteryMethodControlSchema } from './BatteryMethodControlSchema';
import type { BatteryPaymentMethodSchema } from './BatteryPaymentMethodSchema';
/**
 * The user changes the payment method on the Battery screen, or in the token list opened from the iOS Charge screen, with the control used. `control = tab`: a tap on the Crypto or App Store tab under "Pay with" that switches the tab; App Store sends `store`, Crypto sends the method of the token the tab shows. A tap on the tab already selected sends nothing. `control = list`: a pick in the token list. From the Battery screen, every pick, also of the current method (then payment_method equals previous_payment_method); the list closes and the screen shows the packs of the picked method. From the iOS Charge screen, another token opens its Charge and App Store closes Charge; a pick of the current token does nothing and sends nothing. The value follows the token (USD₮ on any network is `usdt`). iOS and Android only; web has no "Pay with".
 */
export type BatteryClickPaymentMethodSchema = {
    eventName: string;
    from: BatteryFromSchema;
    payment_method: BatteryPaymentMethodSchema;
    previous_payment_method: BatteryPaymentMethodSchema;
    control: BatteryMethodControlSchema;
};

