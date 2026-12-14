/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { PerpsEntryPointSchema } from './PerpsEntryPointSchema';
/**
 * An entry into Perps opened the wallet picker or the wallet creation instead of the section, because the current wallet cannot trade Perps (watch-only, Signer, Keystone, testnet, a Ledger where Perps does not allow one, a TON wallet while Perps is off for it). Sent once per such entry; perps_section_opened is sent only if the user then enters with another wallet.
 *
 */
export type PerpsWalletPickerShownSchema = {
    eventName: string;
    entry_point: PerpsEntryPointSchema;
    /**
     * True when the app has another wallet that can trade Perps and the picker lists it; false when it has none and offers creating one.
     *
     */
    has_eligible_wallet: boolean;
};

