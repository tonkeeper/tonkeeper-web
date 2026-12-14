/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The widget size: `system_*` on the Home Screen (and StandBy), `accessory_*` on the Lock Screen. Android has no `accessory_*` widgets, so it sends `system_*` only, also for a widget on its lock screen (Hub mode, the lock screen's widgets while charging, where the device offers it, much like StandBy), by the size the launcher or the lock screen gives the widget: `system_medium` from 250 dp wide, `system_large` from 250 dp wide and 250 dp high, else `system_small`; a widget without a layout of that size reports the largest of its own that fits, or its smallest: `rate` is always `system_small`, `watchlist` never smaller than `system_medium`, `balance`, `actions` and `rate_chart` never larger.
 *
 */
export type WidgetFamilySchema = 'system_small' | 'system_medium' | 'system_large' | 'accessory_circular' | 'accessory_rectangular' | 'accessory_inline';
