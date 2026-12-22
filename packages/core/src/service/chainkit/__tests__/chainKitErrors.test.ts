/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
    chainKitFailureOf,
    isChainKitInsufficientFunds,
    mayHaveReachedChain
} from '../chainKitErrors';

class NodeInsufficientFunds extends Error {}
class NodeRejected extends Error {}
class NodeUnknown extends Error {
    constructor(readonly error?: Error) {
        super();
    }
}
class NodeNetworkWrap extends Error {
    readonly value: Error;

    constructor(value: Error | string) {
        super();
        this.value = typeof value === 'string' ? new Error(value) : value;
    }
}
class NodeNonceTaken extends Error {}
class NodeNoAvailableNodes extends Error {}
class NodeUnauthorized extends Error {}
class ChainBitcoinMemPoolConflict extends Error {}
class ChainInsufficientFunds extends Error {}
class ChainBitcoinInsufficientInputs extends Error {}
class WithCause extends Error {
    constructor(cause?: Error) {
        super('', { cause });
    }
}
class ChainUnknown extends WithCause {}
class SignInsufficientInputs extends Error {}
class SignUnknown extends WithCause {}
class TxUnknown extends WithCause {}

const fakeKit = {
    NodeError: {
        InsufficientFunds: NodeInsufficientFunds,
        Rejected: NodeRejected,
        Unknown: NodeUnknown,
        NetworkWrap: NodeNetworkWrap,
        NonceTaken: NodeNonceTaken,
        NoAvailableNodes: NodeNoAvailableNodes,
        Unauthorized: NodeUnauthorized
    },
    ChainError: {
        InsufficientFunds: ChainInsufficientFunds,
        BitcoinInsufficientInputs: ChainBitcoinInsufficientInputs,
        BitcoinMemPoolConflict: ChainBitcoinMemPoolConflict,
        Unknown: ChainUnknown
    },
    SignError: { InsufficientInputs: SignInsufficientInputs, Unknown: SignUnknown },
    TxError: { Unknown: TxUnknown }
};

const loader = vi.hoisted(() => ({ kit: null as unknown }));
vi.mock('../../../chains/chainkitLoader', () => ({ loadedChainkit: () => loader.kit }));

describe('chainKitFailureOf', () => {
    beforeEach(() => {
        loader.kit = fakeKit;
    });

    it.each([
        ['node', new NodeInsufficientFunds('insufficient funds for gas * price + value')],
        ['chain', new ChainInsufficientFunds('short')],
        ['bitcoin inputs', new ChainBitcoinInsufficientInputs('short')],
        ['sign inputs', new SignInsufficientInputs('short')]
    ])('reads a %s shortage as insufficient funds', (_, error) => {
        expect(chainKitFailureOf(error)).toEqual({ kind: 'insufficientFunds' });
        expect(isChainKitInsufficientFunds(error)).toBe(true);
    });

    it('unwraps shortages nested in Unknown wrappers', () => {
        const nested = new ChainUnknown(
            new SignUnknown(new TxUnknown(new NodeUnknown(new NodeInsufficientFunds('x'))))
        );
        expect(chainKitFailureOf(nested)).toEqual({ kind: 'insufficientFunds' });
    });

    it('passes a node rejection message through', () => {
        expect(chainKitFailureOf(new NodeUnknown(new NodeRejected('nonce too low')))).toEqual({
            kind: 'rejected',
            message: 'nonce too low'
        });
    });

    it('ignores a blank node rejection', () => {
        expect(chainKitFailureOf(new NodeRejected('  '))).toBeUndefined();
    });

    it('returns undefined for other chain-kit and foreign errors', () => {
        expect(chainKitFailureOf(new NodeNetworkWrap('offline'))).toBeUndefined();
        expect(chainKitFailureOf(new ChainUnknown())).toBeUndefined();
        expect(chainKitFailureOf(new Error('boom'))).toBeUndefined();
        expect(chainKitFailureOf('boom')).toBeUndefined();
        expect(chainKitFailureOf(null)).toBeUndefined();
    });

    it('returns undefined before chain-kit has loaded', () => {
        loader.kit = null;
        expect(chainKitFailureOf(new NodeInsufficientFunds('x'))).toBeUndefined();
    });
});

describe('mayHaveReachedChain', () => {
    beforeEach(() => {
        loader.kit = fakeKit;
    });

    it.each([
        ['a lost answer', new NodeNetworkWrap('timeout')],
        ['a raw failure of the request', new NodeUnknown(new Error('Failed to fetch'))],
        ['a nonce that is taken', new NodeNonceTaken('nonce too low')],
        ['a transaction the node has seen', new NodeRejected('already known')],
        ['a TRON duplicate', new NodeNetworkWrap('DUP_TRANSACTION_ERROR: dup transaction')],
        ['an error of no known kind', new Error('boom')]
    ])('holds for %s', (_, error) => {
        expect(mayHaveReachedChain(error)).toBe(true);
    });

    it.each([
        ['a rejection', new NodeRejected('gas required exceeds allowance')],
        ['a short balance', new NodeUnknown(new NodeInsufficientFunds('short'))],
        ['no node to send to', new NodeNoAvailableNodes()],
        ['a missing authorisation', new NodeUnauthorized()],
        ['a TRON refusal', new NodeNetworkWrap('CONTRACT_VALIDATE_ERROR: no balance')],
        [
            'a pending Bitcoin transaction',
            new NodeNetworkWrap(new ChainBitcoinMemPoolConflict('Previous transaction is pending'))
        ]
    ])('does not hold for %s', (_, error) => {
        expect(mayHaveReachedChain(error)).toBe(false);
    });
});
