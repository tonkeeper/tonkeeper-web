import type {
    PerpsAccountRegistration,
    PerpsAccountState as SdkAccountState
} from '@tonkeeper/chainkit';

import type { IStorage } from '../../Storage';
import type { Account } from '../../perpsApiGenerated';
import { chainkit, loadChainkit } from '../../chains/chainkitLoader';
import { delay } from '../../utils/common';
import { perpsAccountHoldsKey } from './perpsAccount';
import { PerpsApi, toPerpsApiError } from './perpsApi';
import { perpsTradingPublicKey } from './perpsAccountSession';
import { ensurePerpsPlusTier } from './perpsAccountTier';
import { mintPerpsReadOnlyToken } from './perpsReadOnlyToken';
import { loadPerpetual, perpsTradingKey } from './perpsTradingKey';
import { readPerpsStoredAccountIndex, savePerpsStoredAccountIndex } from './perpsWalletData';
import { perpsExclusive } from './trading/perpsExclusive';
import { perpsServerClock } from './trading/perpsServerClock';
import { PerpsTradingError } from './trading/perpsTradingError';
import { toPerpsTradingError } from './trading/perpsTradingErrorMapper';
import type { PerpsAccountSession } from './trading/perpsTradingSubmit';

const CONFIRMATION_ATTEMPTS = 18;

const confirmationDelayMs = (attempt: number): number =>
    Math.min(500 * 2 ** Math.min(Math.max(attempt, 0), 3), 4000);

const normalizedHash = (hash: string): string => {
    const value = hash.trim().toLowerCase();
    return value.startsWith('0x') ? value.slice(2) : value;
};

const sdkState = (account: Account, hasL2Key: boolean | undefined): SdkAccountState =>
    chainkit().PerpsAccountState.Companion.create(
        account.accountIndex === undefined ? null : BigInt(account.accountIndex),
        account.l1Address ?? null,
        account.status ?? null,
        hasL2Key ?? null,
        account.collateral ?? null,
        account.availableBalance ?? null
    );

/**
 * The network side of registering the trading key, handed to chain-kit's
 * `activate`. Every answer is checked against the wallet's own address and
 * account, so a registration is never confirmed by another account's state.
 */
export class PerpsActivationDelegate {
    private hadL2KeyBeforeSubmit: boolean | undefined;

    /** The account number of the last answer that passed the owner check. */
    ownedAccountIndex: number | undefined;

    constructor(
        private readonly api: PerpsApi,
        private readonly apiKeyIndex: number,
        private readonly expectedPublicKey: string,
        private readonly ownerAddress: string,
        private readonly storedAccountIndex: number | undefined,
        private readonly sleep: (ms: number) => Promise<unknown>
    ) {}

    async accountState(): Promise<SdkAccountState> {
        const account = await this.api.account.getAccount();
        if (account.accountIndex !== undefined || account.l1Address) this.requireOwned(account);
        this.hadL2KeyBeforeSubmit = account.hasL2Key;
        return sdkState(account, this.holdsOurKey(account) ?? account.hasL2Key);
    }

    async nextNonce(accountIndex: bigint, apiKeyIndex: number): Promise<bigint> {
        const response = await this.api.transactions.getNextNonce({ apiKeyIndex });
        if (BigInt(response.accountIndex) !== accountIndex) {
            throw new PerpsTradingError(
                'protocolFailure',
                'nonce account does not match activation account'
            );
        }
        return BigInt(response.nonce);
    }

    /** Answers with a `PerpsAccountSubmissionOutcome` entry name. */
    async submitRegistration(registration: PerpsAccountRegistration): Promise<string> {
        try {
            const { transactions } = await this.api.transactions.sendTransactions({
                sendTransactionsRequest: {
                    transactions: [{ txType: registration.txType, txInfo: registration.txInfo }]
                }
            });
            const matches =
                transactions.length === 1 &&
                transactions[0].txType === registration.txType &&
                normalizedHash(transactions[0].txHash ?? '') ===
                    normalizedHash(registration.txHash);
            return matches ? 'Accepted' : 'ProtocolFailure';
        } catch (e) {
            const error = await toPerpsApiError(e);
            if (error.isResignRequired) return 'ResignRequired';
            throw error;
        }
    }

    async confirmRegistration(registration: PerpsAccountRegistration): Promise<SdkAccountState> {
        for (let attempt = 0; attempt < CONFIRMATION_ATTEMPTS; attempt++) {
            const account = await this.api.account.getAccount();
            if (
                account.accountIndex === undefined ||
                BigInt(account.accountIndex) !== registration.accountIndex
            ) {
                throw new PerpsTradingError(
                    'protocolFailure',
                    'account key registration was confirmed for another account'
                );
            }
            this.requireOwned(account);
            if (this.isRegistered(account)) return sdkState(account, true);
            await this.sleep(confirmationDelayMs(attempt));
        }
        throw new PerpsTradingError(
            'protocolFailure',
            'account key registration confirmation timed out'
        );
    }

    private requireOwned(account: Account): void {
        if (account.l1Address?.toLowerCase() !== this.ownerAddress.toLowerCase()) {
            throw new PerpsTradingError('protocolFailure', 'account is bound to another address');
        }
        if (
            this.storedAccountIndex !== undefined &&
            account.accountIndex !== undefined &&
            account.accountIndex !== this.storedAccountIndex
        ) {
            throw new PerpsTradingError(
                'protocolFailure',
                'the account number differs from the one saved for this wallet'
            );
        }
        this.ownedAccountIndex = account.accountIndex;
    }

    private holdsOurKey(account: Account): boolean | undefined {
        return perpsAccountHoldsKey(account.apiKeys, this.apiKeyIndex, this.expectedPublicKey);
    }

    private isRegistered(account: Account): boolean {
        const ourKey = this.holdsOurKey(account);
        return (
            ourKey === true ||
            (ourKey === undefined && account.hasL2Key === true) ||
            (account.hasL2Key === true && this.hadL2KeyBeforeSubmit === false)
        );
    }
}

export type PerpsActivationOutcome =
    | { readonly kind: 'active'; readonly session: PerpsAccountSession }
    /** Lighter has no account for the address yet: the first deposit creates it. */
    | { readonly kind: 'noAccount'; readonly l1Address: string };

/**
 * Registers the wallet's trading key on its Lighter account, or finds it
 * registered already. The trading key stays in memory for the session either
 * way, so the first deposit can carry the registration without a second
 * password prompt. Failures are thrown as `PerpsTradingError`.
 */
export const activatePerpsAccount = (args: {
    api: PerpsApi;
    storage: IStorage;
    walletId: string;
    mnemonic: string[];
    sleep?: (ms: number) => Promise<unknown>;
}): Promise<PerpsActivationOutcome> =>
    // One registration per wallet across tabs: a second one would take the same
    // nonce, or burn the next one the first tab's trade is about to use. The one
    // that waits reads the account again and finds the key in place.
    perpsExclusive(`activation:${args.walletId}`, () => activate(args));

const activate = async (args: {
    api: PerpsApi;
    storage: IStorage;
    walletId: string;
    mnemonic: string[];
    sleep?: (ms: number) => Promise<unknown>;
}): Promise<PerpsActivationOutcome> => {
    try {
        const [kit, perpetual] = await Promise.all([loadChainkit(), loadPerpetual()]);
        const tradingKeyHex = await perpsTradingKey({
            walletId: args.walletId,
            mnemonic: async () => args.mnemonic
        });
        const keySource = perpetual.account.keySource(
            kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '))
        );
        const ownerAddress = await keySource.ownerAddress();
        const { lighterApiKeyIndex } = kit.Perpetual.Companion;
        const stored = await readPerpsStoredAccountIndex(args.storage, args.walletId);
        const delegate = new PerpsActivationDelegate(
            args.api,
            lighterApiKeyIndex,
            // The public key does not depend on the account the key is bound to.
            await perpsTradingPublicKey(tradingKeyHex, 0n),
            ownerAddress,
            stored,
            args.sleep ?? delay
        );
        await perpsServerClock.sync();
        const state = await perpetual.account.activate(
            keySource,
            delegate as unknown as Parameters<typeof perpetual.account.activate>[1],
            BigInt(perpsServerClock.signingNowMs())
        );
        if (state.accountIndex === null || state.accountIndex === undefined) {
            return { kind: 'noAccount', l1Address: state.l1Address ?? ownerAddress };
        }
        if (state.hasL2Key !== true) {
            throw new PerpsTradingError(
                'protocolFailure',
                'account key registration did not confirm'
            );
        }
        const { accountIndex } = state;
        if (delegate.ownedAccountIndex !== Number(accountIndex)) {
            throw new PerpsTradingError(
                'protocolFailure',
                'the account number was not checked against the owner'
            );
        }
        if (stored === undefined) {
            await savePerpsStoredAccountIndex(args.storage, args.walletId, Number(accountIndex));
        }
        void ensurePerpsPlusTier({
            api: args.api,
            accountIndex,
            trigger: 'activation',
            tradingKeyHex,
            reissueReadOnlyToken: () =>
                mintPerpsReadOnlyToken({
                    api: args.api,
                    accountIndex,
                    tradingKeyHex: async () => tradingKeyHex
                })
        });
        return {
            kind: 'active',
            session: { accountIndex, apiKeyIndex: lighterApiKeyIndex }
        };
    } catch (e) {
        throw await toPerpsTradingError(e);
    }
};
