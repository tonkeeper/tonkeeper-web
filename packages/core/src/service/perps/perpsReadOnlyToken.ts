import { delay } from '../../utils/common';
import type { PerpsApi } from './perpsApi';
import { perpsLighterAuth } from './perpsAccountSession';
import { isAmbiguousPerpsError } from './trading/perpsTradingError';
import { toPerpsTradingError } from './trading/perpsTradingErrorMapper';

const REISSUE_INTERVAL_MS = 60_000;
const MINT_ATTEMPTS = 3;
const MINT_RETRY_DELAY_MS = 2000;

/**
 * tk-perps reads the account's open orders with a read-only token minted at
 * Lighter. Without one the trading screen answers with no orders at all, which
 * the planner reads as an incomplete account and refuses every limit order
 * on. The service stores the token; only the client can ask for it to be
 * minted, at most once a minute.
 */
export class PerpsReadOnlyToken {
    private minting: Promise<boolean> | undefined;

    private mintedAt: number | undefined;

    constructor(
        private readonly mint: () => Promise<boolean>,
        private readonly now: () => number = Date.now
    ) {}

    /**
     * `true` when a token was minted. A caller that arrives during a mint takes
     * that mint's answer: refused, it would read its orders as if the wallet
     * had no token while one is about to land.
     */
    issue(): Promise<boolean> {
        if (this.minting) return this.minting;
        if (this.mintedAt !== undefined && this.now() - this.mintedAt < REISSUE_INTERVAL_MS) {
            return Promise.resolve(false);
        }
        this.mintedAt = this.now();
        const minting = this.mint()
            .catch(() => false)
            .finally(() => {
                this.minting = undefined;
            });
        this.minting = minting;
        return minting;
    }
}

/**
 * Asks tk-perps to mint the token, signed for with the trading key. `false`
 * when there is no key yet or the service refused; a failure that may be the
 * network's is tried again.
 */
export const mintPerpsReadOnlyToken = async (args: {
    api: PerpsApi;
    accountIndex: bigint;
    tradingKeyHex: () => Promise<string | undefined>;
    sleep?: (ms: number) => Promise<unknown>;
}): Promise<boolean> => {
    const sleep = args.sleep ?? delay;
    for (let attempt = 1; attempt <= MINT_ATTEMPTS; attempt++) {
        try {
            const tradingKeyHex = await args.tradingKeyHex();
            if (!tradingKeyHex) return false;
            const lighterAuth = await perpsLighterAuth({
                tradingKeyHex,
                accountIndex: args.accountIndex
            });
            await args.api.account.issueRoToken({ issueRoTokenRequest: { lighterAuth } });
            return true;
        } catch (e) {
            const error = await toPerpsTradingError(e);
            if (attempt >= MINT_ATTEMPTS || !isAmbiguousPerpsError(error.kind)) return false;
            await sleep(MINT_RETRY_DELAY_MS);
        }
    }
    return false;
};
