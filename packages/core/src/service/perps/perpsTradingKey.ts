import type { Perpetual } from '@tonkeeper/chainkit';

import { loadChainkit } from '../../chains/chainkitLoader';
import { validateBip39Mnemonic } from '../mnemonicService';
import { PerpsTradingError } from './trading/perpsTradingError';

let perpetual: Promise<Perpetual> | undefined;

/** chain-kit's Lighter SDK, its wasm booted once per app run. */
export const loadPerpetual = (): Promise<Perpetual> => {
    perpetual ??= loadChainkit()
        .then(async kit => {
            const instance = new kit.Perpetual();
            await instance.ready();
            return instance;
        })
        .catch(e => {
            perpetual = undefined;
            throw e;
        });
    return perpetual;
};

const sessionKeys = new Map<string, string>();

/**
 * The wallet's Lighter trading key, derived from its BIP39 seed. It is kept
 * in memory for the session only: deriving it again costs the same
 * password prompt as reading a stored copy would, so nothing goes to disk.
 * TON mnemonics carry no such key and are refused.
 */
export const perpsTradingKey = async (args: {
    walletId: string;
    mnemonic: () => Promise<string[]>;
}): Promise<string> => {
    const cached = sessionKeys.get(args.walletId);
    if (cached) return cached;

    const mnemonic = await args.mnemonic();
    if (!(await validateBip39Mnemonic(mnemonic))) {
        throw new PerpsTradingError('validation', 'perps needs a BIP39 seed');
    }
    const [kit, sdk] = await Promise.all([loadChainkit(), loadPerpetual()]);
    const wallet = kit.CryptoWallet.Companion.fromMnemonic(mnemonic.join(' '));
    const key = await sdk.account.keySource(wallet).deriveTradingKeyHex();
    sessionKeys.set(args.walletId, key);
    return key;
};

/** The cached key without asking for the seed; `undefined` until it has been derived this session. */
export const cachedPerpsTradingKey = (walletId: string): string | undefined =>
    sessionKeys.get(walletId);

/** Drops one wallet's session key, or every wallet's without a `walletId`. */
export const forgetPerpsTradingKeys = (walletId?: string): void => {
    if (walletId === undefined) sessionKeys.clear();
    else sessionKeys.delete(walletId);
};
