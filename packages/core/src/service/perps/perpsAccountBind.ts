import { Wallet } from 'ethers';

import type { Account } from '../../perpsApiGenerated';
import { loadChainkitWallet } from '../../chains/chainkitLoader';
import { concatBytes, lp, utf8 } from '../chainkit/proofPrimitives';
import { signWalletProof } from '../chainkit/walletAuthService';
import { PerpsApi, toPerpsApiError } from './perpsApi';
import { perpsServerClock } from './trading/perpsServerClock';
import { PerpsTradingError, perpsTradingErrorFromApi } from './trading/perpsTradingError';

const BIND_PROOF_DOMAIN = 'perps.account.bind.v1';
const BIND_DEADLINE_SECONDS = 300;

const LINK_WALLET_DOMAIN = { name: 'TonkeeperPerps', version: '1', chainId: 1 } as const;
const LINK_WALLET_TYPES = {
    LinkWallet: [
        { name: 'walletId', type: 'string' },
        { name: 'deadline', type: 'uint64' }
    ]
};

export interface PerpsAccountBinding {
    /** The wallet's Ethereum address, lowercase. */
    readonly l1Address: string;
    /** Unix seconds. */
    readonly deadline: number;
    readonly signature: string;
    readonly proof: string;
}

const signatureBody = (value: string, field: string): string => {
    const lower = value.toLowerCase();
    const body = lower.startsWith('0x') ? lower.slice(2) : lower;
    if (!/^[0-9a-f]{130}$/.test(body)) {
        throw new PerpsTradingError('validation', `account binding ${field} is malformed`);
    }
    return body;
};

/**
 * What `POST /account/bind` takes: the Ethereum key signs that it links the
 * wallet id until the deadline, and the wallet root key proves that the same
 * wallet names that address. The address itself is never sent; the service
 * recovers it from the signature.
 */
export const signPerpsAccountBinding = async (args: {
    walletId: string;
    /** The wallet root key, as the account stores it. */
    walletAuthKey: string;
    mnemonic: string[];
    nowMs?: number;
}): Promise<PerpsAccountBinding> => {
    const wallet = await loadChainkitWallet();
    const privateKey = wallet.derivePrivateKeyHex(args.mnemonic.join(' '), 'eth');
    const owner = new Wallet(privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`);
    const l1Address = owner.address.toLowerCase();
    if (args.nowMs === undefined) await perpsServerClock.sync();
    const deadline =
        Math.floor((args.nowMs ?? perpsServerClock.signingNowMs()) / 1000) + BIND_DEADLINE_SECONDS;
    const signature = await owner.signTypedData(LINK_WALLET_DOMAIN, LINK_WALLET_TYPES, {
        walletId: args.walletId,
        deadline
    });
    const proof = signWalletProof(
        args.walletAuthKey,
        concatBytes(lp(utf8(BIND_PROOF_DOMAIN)), lp(utf8(args.walletId)), lp(utf8(l1Address)))
    );
    return {
        l1Address,
        deadline,
        signature: `0x${signatureBody(signature, 'signature')}`,
        proof: signatureBody(proof, 'proof')
    };
};

export type PerpsAccountBindOutcome =
    | { readonly kind: 'bound'; readonly account: Account }
    /** The service holds another address for this wallet; a binding never moves. */
    | { readonly kind: 'addressMismatch'; readonly expected: string; readonly bound: string }
    /** Another wallet holds this address or the Lighter account behind it. */
    | { readonly kind: 'ownedByAnotherWallet'; readonly reason: string };

/**
 * Records which Ethereum address the wallet owns. It is the step before the
 * first deposit, which is recorded only against a bound address. An account
 * with no index yet is not a failure: every wallet starts there.
 */
export const bindPerpsAccount = async (
    api: PerpsApi,
    binding: PerpsAccountBinding
): Promise<PerpsAccountBindOutcome> => {
    let account: Account;
    try {
        account = await api.account.bindAccount({
            bindAccountRequest: {
                deadline: binding.deadline,
                signature: binding.signature,
                proof: binding.proof
            }
        });
    } catch (e) {
        const error = await toPerpsApiError(e);
        if (error.isConflict) {
            return {
                kind: 'ownedByAnotherWallet',
                reason: error.reason ?? error.code ?? 'conflict'
            };
        }
        throw perpsTradingErrorFromApi(error);
    }
    const bound = account.l1Address?.toLowerCase() ?? '';
    if (bound !== binding.l1Address) {
        return { kind: 'addressMismatch', expected: binding.l1Address, bound };
    }
    return { kind: 'bound', account };
};
