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
 * The user taps "Top up for …" on the Battery screen with a pack picked (or an amount entered under "Other"), before the store sheet or the confirmation opens. Sent on every tap. On iOS, Continue on the Charge screen sends it too; Charge opens from a battery deeplink that names a token.
 */
export type BatterySelectSchema = {
    eventName: string;
    from: BatteryFromSchema;
    type: BatteryPaymentTypeSchema;
    size: BatteryPackSizeSchema;
    promo?: BatteryPromoSchema;
    jetton?: BatteryJettonSchema;
};

