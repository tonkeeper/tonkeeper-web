/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetChainSchema } from './AssetChainSchema';
import type { DepositScreenSchema } from './DepositScreenSchema';
import type { RampSourceSchema } from './RampSourceSchema';
import type { WalletModeSchema } from './WalletModeSchema';
/**
 * The user acts on a deposit address on the Receive screen. One event per action. `place` is where it happens: `chain_list` is a row of the multichain list, `qr` is the QR screen of one chain (or a TON wallet's tab). `network` is the chain of the address acted on.
 * - open_qr: a chain's QR is opened from the list (this is how the user
 * picks a network in a multichain wallet)
 * - copy_address: the address is copied (a copy button, or a tap on the
 * address where it copies)
 * - share_address: the system share sheet is opened for the address - switch_address_type: another address type of the same chain is picked
 * (for example a TON wallet version or a Bitcoin address format)
 *
 */
export type DepositReceiveActionSchema = {
    eventName: string;
    from: RampSourceSchema;
    wallet_mode: WalletModeSchema;
    deposit_screen?: DepositScreenSchema;
    action: 'open_qr' | 'copy_address' | 'share_address' | 'switch_address_type';
    place: 'chain_list' | 'qr';
    network: AssetChainSchema;
};

