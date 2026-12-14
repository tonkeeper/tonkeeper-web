/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Payment method, coarse: `store` is App Store on iOS and Google Play on Android (the platform tells which), `usdt` is USD₮ on any network, `gram` is GRAM, `other_crypto` is any other token. The value follows the token, not its network: a USD₮ of another network is still `usdt`. Token symbols and networks are not sent.
 */
export type BatteryPaymentMethodSchema = 'store' | 'usdt' | 'gram' | 'other_crypto';
