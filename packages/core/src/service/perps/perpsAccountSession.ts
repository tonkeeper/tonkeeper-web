import type { PerpsKeySource } from '@tonkeeper/chainkit';

import { chainkit } from '../../chains/chainkitLoader';
import { perpsAccountHoldsKey } from './perpsAccount';
import type { PerpsAccountState } from './perpsAccount';
import { loadPerpetual } from './perpsTradingKey';
import { perpsValue } from './trading/perpsPlannerSdk';
import { perpsServerClock } from './trading/perpsServerClock';
import type { PerpsAccountSession } from './trading/perpsTradingSubmit';

const LIGHTER_AUTH_LIFETIME_SECONDS = 300;

/**
 * A key source that holds the trading key alone. It answers for what the
 * trading key signs; anything that needs the owner's Ethereum key takes the
 * seed, and so a password prompt.
 */
const tradingKeyOnlySource = (tradingKeyHex: string): PerpsKeySource =>
    ({
        deriveTradingKeyHex: async () => tradingKeyHex,
        ownerAddress: async () => {
            throw new Error('the trading key cannot answer for the owner address');
        },
        signOwnerMessage: async () => null
    } as unknown as PerpsKeySource);

/** The short-lived Lighter authorization tk-perps takes to act for the account. */
export const perpsLighterAuth = async (args: {
    tradingKeyHex: string;
    accountIndex: bigint;
}): Promise<string> => {
    const perpetual = await loadPerpetual();
    await perpsServerClock.sync();
    const deadline =
        Math.floor(perpsServerClock.signingNowMs() / 1000) + LIGHTER_AUTH_LIFETIME_SECONDS;
    return perpetual.account.authorization(
        tradingKeyOnlySource(args.tradingKeyHex),
        args.accountIndex,
        BigInt(deadline)
    );
};

export const perpsTradingPublicKey = async (
    tradingKeyHex: string,
    accountIndex: bigint
): Promise<string> => {
    const perpetual = await loadPerpetual();
    const { lighterChainId } = chainkit().Perpetual.Companion;
    return perpsValue(perpetual.lighter.signingKey(tradingKeyHex, accountIndex, lighterChainId))
        .publicKeyHex;
};

/**
 * What the wallet trades with, or nothing while it cannot: the account is not
 * active, this session holds no trading key, the key Lighter has on record is
 * not this one and has to be registered again, or the backend names another
 * account than the one saved after the owner check. The account number comes
 * from that saved record; with none saved, the backend's answer is not trusted.
 */
export const perpsTradingSession = async (
    state: PerpsAccountState,
    tradingKeyHex: string | undefined,
    storedAccountIndex: number | undefined
): Promise<PerpsAccountSession | undefined> => {
    if (state.kind !== 'active' || !tradingKeyHex) return undefined;
    if (storedAccountIndex === undefined || state.accountIndex !== storedAccountIndex) {
        return undefined;
    }
    const accountIndex = BigInt(storedAccountIndex);
    const publicKey = await perpsTradingPublicKey(tradingKeyHex, accountIndex);
    const apiKeyIndex = chainkit().Perpetual.Companion.lighterApiKeyIndex;
    const holdsOurKey = perpsAccountHoldsKey(state.apiKeys, apiKeyIndex, publicKey);
    if (!(holdsOurKey ?? state.hasL2Key)) return undefined;
    return { accountIndex, apiKeyIndex };
};
