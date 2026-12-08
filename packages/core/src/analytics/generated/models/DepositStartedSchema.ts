/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * User entered the Add Funds screen. With the native onramp (the multichain "Buy crypto" screen, behind the `android_moonpay_ramp_enabled` / `ios_moonpay_ramp_enabled` flags) a multichain wallet's buying opens "Buy crypto" directly and skips Add Funds; the event is then sent when "Buy crypto" opens, once per opening (not again on rotation or on the way back from its pickers), with `wallet_mode = multi` and `available_options = [buy_with_fiat]`. That includes the entries that come with an asset (for example the Buy button of a token's screen, a top up from a send, a withdrawal, a WalletConnect or TonConnect confirmation, staking or the migration), which sent no deposit_started before. On "Buy crypto" it is sent with `deposit_screen = buy_crypto`.
 *
 */
export type DepositStartedSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    deposit_screen?: DepositScreenSchema;
    /**
     * Slugs of the options shown to the user on this screen. Use standard identifier slugs from the backend response.
     *
     */
    available_options: Array<string>;
};

