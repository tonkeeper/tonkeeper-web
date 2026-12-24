import type { Account, AccountAPIKey } from '../../perpsApiGenerated';
import { MultichainWalletAuthHeadersSource } from '../chainkit/multichainApiAuth';
import { createPerpsApi, toPerpsApiError } from './perpsApi';

/**
 * Where the wallet stands with its Lighter account: `unbound` before the
 * wallet is linked to one, `inactive` while the account has no index yet
 * (nothing deposited), `active` once it trades.
 */
export type PerpsAccountState =
    | { kind: 'unbound' }
    | { kind: 'inactive' }
    | {
          kind: 'active';
          accountIndex: number;
          /**
           * Free funds in USD, as a decimal string. Unset when the service could
           * not read them, as without a read-only token: unknown, not zero. An
           * account without a trading key has no orders, so all its collateral is free.
           */
          availableBalance?: string;
          hasL2Key: boolean;
          hasRoToken: boolean;
          l1Address: string;
          /** Unset when the service does not list the account's keys. */
          apiKeys?: readonly AccountAPIKey[];
      };

export const perpsAccountStateOf = (account: Account): PerpsAccountState => {
    if (!account.l1Address) {
        return { kind: 'unbound' };
    }
    if (account.accountIndex === undefined || account.accountIndex === null) {
        return { kind: 'inactive' };
    }
    const hasL2Key = account.hasL2Key ?? false;
    return {
        kind: 'active',
        accountIndex: account.accountIndex,
        availableBalance: account.availableBalance ?? (hasL2Key ? undefined : account.collateral),
        hasL2Key,
        hasRoToken: account.hasRoToken ?? false,
        l1Address: account.l1Address,
        apiKeys: account.apiKeys
    };
};

/**
 * The account to mint a read-only token for, when it lacks a working one. The
 * token is signed for with the trading key, so an account that has no key
 * registered yet, as after a first deposit, cannot get one.
 */
export const perpsAccountToMintTokenFor = (
    state: PerpsAccountState | undefined
): number | undefined => {
    if (state?.kind !== 'active' || !state.hasL2Key) return undefined;
    return !state.hasRoToken || state.availableBalance === undefined
        ? state.accountIndex
        : undefined;
};

export const getPerpsAccountState = async (
    wallet: MultichainWalletAuthHeadersSource,
    fetchImpl?: typeof fetch
): Promise<PerpsAccountState> =>
    perpsAccountStateOf(
        await createPerpsApi(wallet, fetchImpl)
            .account.getAccount()
            .catch(async e => {
                throw await toPerpsApiError(e);
            })
    );

const normalizedKey = (key: string): string => {
    const value = key.trim().toLowerCase();
    return value.startsWith('0x') ? value.slice(2) : value;
};

/** Unset when the account does not list its keys. */
export const perpsAccountHoldsKey = (
    apiKeys: readonly AccountAPIKey[] | undefined,
    apiKeyIndex: number,
    publicKey: string
): boolean | undefined =>
    apiKeys?.some(
        key =>
            key.apiKeyIndex === apiKeyIndex &&
            normalizedKey(key.publicKey) === normalizedKey(publicKey)
    );
