/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetChainSchema } from './AssetChainSchema';
import type { DappAppFromSchema } from './DappAppFromSchema';
import type { EarnSignMethodSchema } from './EarnSignMethodSchema';
import type { EarnVaultIdSchema } from './EarnVaultIdSchema';
/**
 * Fired when the user declines an Earn request by closing the confirmation sheet or dismissing the passcode prompt; the page gets the standard 4001 (user rejected the request) error, USER_REJECTED on Solana. A request has no timeout — it waits until the user answers. A request the wallet withdraws without the user's answer is reported here too: on Android an EVM request whose page reloads, on iOS a request still waiting for its turn when the page closes, and a waiting Solana one also when its page reloads. Properties repeat the matching earn_sign_request.
 *
 */
export type EarnSignRejectedSchema = {
    eventName: string;
    from: DappAppFromSchema;
    method: EarnSignMethodSchema;
    chain: AssetChainSchema;
    vault_id?: EarnVaultIdSchema;
};

