/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Why this payment method is preselected. `saved` is the method the user picked before on this wallet, still offered. `default` is the app's choice when no saved method is offered: the first token in "Pay with" order that can buy the smallest pack, else the store (App Store on iOS, Google Play on Android), else the first token.
 */
export type BatteryMethodSourceSchema = 'saved' | 'default';
