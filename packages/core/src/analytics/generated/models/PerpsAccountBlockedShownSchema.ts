/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The Perps home screen shows the banner for a blocked account. The trading venue (Lighter) can block a user's Perps account: it then refuses every trading transaction, and the only way out is a withdrawal on Ethereum that the wallet signs itself. The app learns of the block only from a refused transaction and remembers it on the device for the wallet this was learned for, so the banner shows from that refusal on. It replaces the deposit button. Sent when the home screen shows the banner, and again when the banner changes state (the balance falls under the minimum, a withdrawal is sent, its time runs out); not on a redraw or on coming back from a market page. The withdrawable and below_minimum states are sent only once the balance is read and, when the account can read them, the open positions; an account without a read-only token settles on the balance alone and can send a second state once its positions load (iOS; Android reads the balance and the positions together, so it waits for both). Not sent while the region banner is shown (perps_region_restricted_shown with surface = banner): that banner wins. Count users by state. iOS from TK-7370, Android from TK-7488.
 *
 */
export type PerpsAccountBlockedShownSchema = {
    eventName: string;
    /**
     * What the banner offers:
     *
     * - withdrawable: the Withdraw button, which starts the withdrawal
     * - below_minimum: the withdrawable balance is under the 1 USDC minimum of the withdrawal (with open positions 5% of the balance stays behind, as in the withdrawal itself, when the positions are read); no button
     * - withdrawing: a withdrawal on Ethereum was sent less than 45 minutes ago and is on its way; no button
     *
     */
    state: 'withdrawable' | 'below_minimum' | 'withdrawing';
};

