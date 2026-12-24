/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Entry point the Battery screen was opened from (the same value on every event of one opening). `resend` is for battery_success only. Android re-sends a Google Play purchase that was paid but not credited (found by queryPurchasesAsync at app start, on opening the Battery screen or on Restore). There is no battery_select for it in this opening. Exclude `from = resend` from funnels. No client sends it yet.
 */
export type BatteryFromSchema = 'wallet' | 'settings' | 'tron_fees' | 'insufficient_funds' | 'deeplink' | 'send' | 'battery_banner' | 'resend';
