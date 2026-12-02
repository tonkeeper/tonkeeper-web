import { IAppSdk } from '../AppSdk';
import { MultichainChainCode, orderMultichainChains } from '../chains/multichain-chain-order';
import { Account, AccountMultichain, AccountSecret } from '../entries/account';
import { IStorage } from '../Storage';
import { decryptWalletSecret, walletSecretFromString } from './mnemonicService';
import { getPasswordByNotification } from './sign/secrets';
import { accountsStorage } from './accountsStorage';
import {
    reregisterMultichainWallet,
    storedMultichainRegistrationChains
} from './chainkit/multichainApiAuth';
import { deriveMultichainWalletAuth, isMultichainWalletIdV2 } from './chainkit/walletAuthService';
import { deriveNonTonMultichainWallet, deriveRegisterAccounts } from './multichainCreateService';

/**
 * Networks that joined the multichain wallet after its first release.
 * Accounts created before them lack their registration rows (and, for
 * Solana, the wallet itself) until {@link addMissingMultichainNetworks}
 * runs with the seed in hand; Receive marks them as new.
 */
export const NEW_MULTICHAIN_NETWORKS = [
    'sol',
    'polygon',
    'avax',
    'robinhood'
] as const satisfies readonly MultichainChainCode[];

export type NewMultichainNetwork = (typeof NEW_MULTICHAIN_NETWORKS)[number];

export const isNewMultichainNetwork = (network: string): network is NewMultichainNetwork =>
    (NEW_MULTICHAIN_NETWORKS as readonly string[]).includes(network);

/**
 * The new networks `account` cannot use yet: Solana without a wallet, and
 * any new network the backend was never asked to index for the seed. An
 * account without a format-2 wallet id has no registration to extend, so
 * every new network counts as missing — adding them registers the seed
 * from scratch and upgrades the id.
 */
export const missingMultichainNetworks = async (
    storage: IStorage,
    account: AccountMultichain
): Promise<NewMultichainNetwork[]> => {
    const registered =
        account.walletAuthKey && isMultichainWalletIdV2(account.multichainWalletId)
            ? await storedMultichainRegistrationChains(storage, account.multichainWalletId)
            : undefined;
    const hasSolWallet = account.getWalletByChain('sol') !== undefined;
    return orderMultichainChains(
        NEW_MULTICHAIN_NETWORKS.filter(
            network => !registered?.has(network) || (network === 'sol' && !hasSolWallet)
        )
    );
};

/** Multichain accounts of one seed: the first holds it, the rest are its other TON versions. */
export interface MultichainSeedGroup {
    accounts: AccountMultichain[];
    missing: NewMultichainNetwork[];
}

/**
 * Every seed in `accounts` that lacks a new network, with the union of
 * what its accounts lack in display order.
 */
export const multichainSeedsMissingNetworks = async (
    storage: IStorage,
    accounts: readonly Account[]
): Promise<MultichainSeedGroup[]> => {
    const groups = new Map<string, AccountMultichain[]>();
    for (const account of accounts) {
        if (account.type !== 'multichain') continue;
        const seedKey = account.activeTonWallet.publicKey;
        groups.set(seedKey, [...(groups.get(seedKey) ?? []), account]);
    }

    const result: MultichainSeedGroup[] = [];
    for (const group of groups.values()) {
        const missing = new Set<NewMultichainNetwork>();
        for (const account of group) {
            (await missingMultichainNetworks(storage, account)).forEach(n => missing.add(n));
        }
        if (missing.size > 0) {
            result.push({ accounts: group, missing: orderMultichainChains([...missing]) });
        }
    }
    return result;
};

/**
 * Seeds of the given groups, asking for the app password at most once
 * however many password-protected seeds there are.
 */
export const resolveMultichainSeedMnemonics = async (
    sdk: IAppSdk,
    groups: readonly MultichainSeedGroup[]
): Promise<string[][]> => {
    let password: string | undefined;
    const mnemonics: string[][] = [];
    for (const { accounts } of groups) {
        const { auth } = accounts[0];
        let secret: AccountSecret;
        if (auth.kind === 'password') {
            password ??= await getPasswordByNotification(sdk);
            secret = await decryptWalletSecret(auth.encryptedSecret, password);
        } else {
            if (!sdk.keychain) {
                throw new Error('Keychain is undefined');
            }
            secret = await walletSecretFromString(
                await sdk.keychain.getData(auth.keychainStoreKey)
            );
        }
        if (secret.type !== 'mnemonic') {
            throw new Error('Unexpected secret type');
        }
        mnemonics.push(secret.mnemonic);
    }
    return mnemonics;
};

/**
 * Give one seed's accounts every new network: register the seed with the
 * full account list first, and only once the backend accepts it add the
 * Solana wallet and persist the accounts — a failed registration leaves
 * everything as it was so the next pass retries. Registration also
 * upgrades an account without a format-2 wallet id.
 */
export const addMissingMultichainNetworks = async (
    sdk: IAppSdk,
    group: MultichainSeedGroup,
    mnemonic: string[]
): Promise<AccountMultichain[]> => {
    const walletAuth = await deriveMultichainWalletAuth(mnemonic);
    await reregisterMultichainWallet(
        sdk.storage,
        walletAuth,
        await deriveRegisterAccounts(mnemonic)
    );

    const solWallet = await deriveNonTonMultichainWallet('sol', mnemonic.join(' '));
    // Re-read what is stored: the group may be a snapshot from before an
    // edit, such as a rename or a secret re-encrypted on unlock.
    const storage = accountsStorage(sdk.storage);
    const ids = group.accounts.map(a => a.id);
    const current = (await storage.getAccounts()).filter(
        (a): a is AccountMultichain => a.type === 'multichain' && ids.includes(a.id)
    );
    const updated = current.map(account => {
        const copy = account.clone();
        if (!copy.getWalletByChain('sol')) {
            copy.wallets = [...copy.wallets.filter(w => w.id !== solWallet.id), solWallet];
            copy.activeWalletByChain = { ...copy.activeWalletByChain, sol: solWallet.id };
        }
        if (!copy.enabledChains.includes('sol')) {
            copy.enabledChains = [...copy.enabledChains, 'sol'];
        }
        copy.multichainWalletId = walletAuth.walletId;
        copy.walletAuthKey = walletAuth.walletAuthKey;
        return copy;
    });
    await storage.updateAccountsInState(updated);
    return updated;
};
