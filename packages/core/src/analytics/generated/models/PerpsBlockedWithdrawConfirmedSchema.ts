/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The user of a blocked Perps account confirmed the withdrawal with the passcode, and the Ethereum transaction was sent, or the app could not tell whether the broadcast arrived and it may still land. The wallet signs the withdrawal itself: the whole withdrawable balance goes as USDC to the wallet's own Ethereum address, the gas is paid in ETH, and the money arrives in about 30 minutes. Sent once per confirmation. A cancelled passcode and a failure before the send report nothing (perps_blocked_withdraw_failed is sent for a failure). No amount, hash or address: what arrived comes from the chain and the Perps backend. iOS from TK-7370, Android from TK-7488.
 *
 */
export type PerpsBlockedWithdrawConfirmedSchema = {
    eventName: string;
};

