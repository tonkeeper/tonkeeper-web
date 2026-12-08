/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The state of the app at the moment of the event:
 *
 * - active: the app is on screen
 * - background: another app is on screen, or the user went to the home
 * screen; the phone screen is on and unlocked
 * - screen_locked: the phone screen is off or locked
 *
 */
export type LedgerAppStateSchema = 'active' | 'background' | 'screen_locked';
