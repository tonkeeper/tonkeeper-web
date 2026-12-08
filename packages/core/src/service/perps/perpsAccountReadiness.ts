import type { IStorage } from '../../Storage';
import { isUserCancellation } from '../../errors/UserCancelledError';
import type { PerpsAccountState } from './perpsAccount';
import { activatePerpsAccount } from './perpsAccountActivation';
import { perpsTradingSession } from './perpsAccountSession';
import type { PerpsApi } from './perpsApi';
import { loadChainkit } from '../../chains/chainkitLoader';
import { cachedPerpsTradingKey, loadPerpetual, perpsTradingKey } from './perpsTradingKey';
import {
    readPerpsOwnerAddress,
    readPerpsStoredAccountIndex,
    savePerpsOwnerAddress,
    savePerpsStoredAccountIndex
} from './perpsWalletData';
import { PerpsTradingError } from './trading/perpsTradingError';
import { toPerpsTradingError } from './trading/perpsTradingErrorMapper';

/**
 * Whether an active account must be made ready on this device before it
 * trades: Lighter holds no trading key, or not the one this session derived.
 * The key lives in memory only, so a session that has not asked for the
 * password yet counts too; the password alone settles that when Lighter
 * already holds the key the seed derives.
 */
export const perpsAccountNeedsActivation = async (
    state: PerpsAccountState,
    tradingKeyHex: string | undefined,
    storedAccountIndex: number | undefined
): Promise<boolean> =>
    state.kind === 'active' &&
    (await perpsTradingSession(state, tradingKeyHex, storedAccountIndex)) === undefined;

export type PerpsTradingReadiness =
    /**
     * Nothing was registered: the account trades with the key it holds, or
     * has no account to trade with yet.
     */
    | 'ready'
    /** The trading key was registered on the account just now. */
    | 'activated';

/**
 * Makes the wallet's account able to trade on this device. It asks for the
 * password only when this session has no trading key Lighter holds, and
 * registers the key with the seed that password opened, so a restored wallet
 * or a key changed on another device costs one prompt. An account that is
 * not active has nothing to register a key on and is left to the trade to
 * refuse. A closed prompt is `activationCanceled`; every failure is thrown as
 * `PerpsTradingError`.
 */
export const ensurePerpsTradingReady = async (args: {
    api: PerpsApi;
    storage: IStorage;
    walletId: string;
    accountState: () => Promise<PerpsAccountState>;
    mnemonic: () => Promise<string[]>;
}): Promise<PerpsTradingReadiness> => {
    try {
        const state = await args.accountState();
        const stored = await readPerpsStoredAccountIndex(args.storage, args.walletId);
        if (
            !(await perpsAccountNeedsActivation(
                state,
                cachedPerpsTradingKey(args.walletId),
                stored
            ))
        ) {
            return 'ready';
        }
        let mnemonic: string[];
        try {
            mnemonic = await args.mnemonic();
        } catch (e) {
            if (isUserCancellation(e)) throw new PerpsTradingError('activationCanceled');
            throw e;
        }
        const tradingKeyHex = await perpsTradingKey({
            walletId: args.walletId,
            mnemonic: async () => mnemonic
        });
        if (!(await perpsAccountNeedsActivation(state, tradingKeyHex, stored))) return 'ready';
        const outcome = await activatePerpsAccount({
            api: args.api,
            storage: args.storage,
            walletId: args.walletId,
            mnemonic
        });
        if (outcome.kind !== 'active') {
            throw new PerpsTradingError('activationRequired', 'no account to register the key on');
        }
        return 'activated';
    } catch (e) {
        throw await toPerpsTradingError(e);
    }
};

/**
 * Saves the Ethereum address the open seed derives, so an account that turns
 * active after a deposit can be checked against it with no password prompt.
 */
export const recordPerpsOwnerAddress = async (args: {
    storage: IStorage;
    walletId: string;
    mnemonic: string[];
}): Promise<void> => {
    const [kit, perpetual] = await Promise.all([loadChainkit(), loadPerpetual()]);
    const keySource = perpetual.account.keySource(
        kit.CryptoWallet.Companion.fromMnemonic(args.mnemonic.join(' '))
    );
    await savePerpsOwnerAddress(args.storage, args.walletId, await keySource.ownerAddress());
};

/**
 * Saves the account number of an active account whose owner is the address
 * the seed derived at a deposit. Does nothing when a number is saved, no
 * address was recorded, or the account is bound to another address. Answers
 * whether it saved.
 */
export const settlePerpsStoredAccountIndex = async (args: {
    storage: IStorage;
    walletId: string;
    state: PerpsAccountState;
}): Promise<boolean> => {
    const { state } = args;
    if (state.kind !== 'active') return false;
    if ((await readPerpsStoredAccountIndex(args.storage, args.walletId)) !== undefined) {
        return false;
    }
    const owner = await readPerpsOwnerAddress(args.storage, args.walletId);
    if (owner === undefined || owner.toLowerCase() !== state.l1Address.toLowerCase()) {
        return false;
    }
    await savePerpsStoredAccountIndex(args.storage, args.walletId, state.accountIndex);
    return true;
};
