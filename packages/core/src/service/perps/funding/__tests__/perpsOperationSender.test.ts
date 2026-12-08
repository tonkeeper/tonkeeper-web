/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../../chains/chainkitLoader', () => ({
    chainkit: vi.fn(),
    loadChainkit: vi.fn()
}));
vi.mock('../../../chainkit/chainKitClient', () => ({
    chainKitAddressTypeOf: vi.fn(() => 'default'),
    chainKitChainOf: vi.fn(() => 'eth'),
    getChainKitMediator: vi.fn()
}));
vi.mock('../../../chainkit/multichainTransferService', () => ({
    buildChainKitAsset: vi.fn(() => ({})),
    parseTransferAsset: vi.fn(() => ({}))
}));

import { chainkit } from '../../../../chains/chainkitLoader';
import { getChainKitMediator } from '../../../chainkit/chainKitClient';
import {
    checkDocumentAuthorizations,
    PerpsOperationError,
    sendPerpsOperation
} from '../perpsOperationSender';

const OWNER = '0x1111111111111111111111111111111111111111';

const authorizationsJson = (nonce: unknown) =>
    JSON.stringify([{ id: 'auth-1', type: 'eip7702/authorization', meta: { nonce } }]);

const mediatorWithNonce = (nonce: bigint | null) =>
    ({
        account: {
            estimateNonce: vi.fn(async () => ({ isOk: nonce !== null, value: nonce, error: 'x' }))
        }
    } as never);

const kindOf = async (run: () => Promise<unknown>): Promise<string | undefined> => {
    try {
        await run();
    } catch (e) {
        if (e instanceof PerpsOperationError) return e.kind;
        throw e;
    }
    return undefined;
};

describe('checkDocumentAuthorizations', () => {
    it('signs an authorization for the current nonce', async () => {
        expect(
            await kindOf(() =>
                checkDocumentAuthorizations(
                    mediatorWithNonce(5n),
                    {} as never,
                    authorizationsJson(5)
                )
            )
        ).toBeUndefined();
    });

    it.each([4, 6, '5', null])('refuses nonce %s when the current one is 5', async nonce => {
        expect(
            await kindOf(() =>
                checkDocumentAuthorizations(
                    mediatorWithNonce(5n),
                    {} as never,
                    authorizationsJson(nonce)
                )
            )
        ).toBe('staleAuthorization');
    });

    it('refuses when the current nonce cannot be read', async () => {
        expect(
            await kindOf(() =>
                checkDocumentAuthorizations(
                    mediatorWithNonce(null),
                    {} as never,
                    authorizationsJson(5)
                )
            )
        ).toBe('nonceUnavailable');
    });
});

describe('sendPerpsOperation validation', () => {
    it('does not sign when the chain library refuses the operation', async () => {
        const sign = vi.fn();
        const validate = vi.fn(async () => ({ refused: true, type: 'ForeignDelegate' }));
        vi.mocked(getChainKitMediator).mockResolvedValue({
            operation: { validate, sign, calculateFee: vi.fn() },
            account: { estimateNonce: vi.fn() }
        } as never);
        class Spend {
            constructor(readonly asset: unknown, readonly amount: bigint) {}
        }
        const Intent = Object.assign(
            class {
                constructor(...parts: unknown[]) {
                    Object.assign(this, { parts });
                }
            },
            { Spend, Source: { Wallet: 'wallet' } }
        );
        vi.mocked(chainkit).mockReturnValue({
            Intent,
            Operation: {
                Companion: {
                    parseWith: () => ({ payloads: [{ id: 'p1' }] })
                }
            },
            CryptoWallet: {
                Companion: {
                    fromMnemonic: () => ({
                        getAddress: () => ({ display: OWNER }),
                        getPublicKeyHex: () => '',
                        getPublicKeySegWit: () => ''
                    })
                }
            },
            Address: { Companion: { force: () => ({}) } },
            Asset: { Coin: { Companion: { of: () => ({}) } } },
            Account: { Companion: { owned: () => ({}), watch: () => ({}) } }
        } as never);

        const kind = await kindOf(() =>
            sendPerpsOperation({
                operationId: 'op-1',
                payloadsJson: '[]',
                source: { network: 'eth', address: OWNER, addressType: 'default' },
                mnemonic: ['a'],
                intent: {
                    assetId: 'eth/mainnet/coin',
                    symbol: 'ETH',
                    decimals: 18,
                    amountUnits: 1n
                },
                expiresAtMs: Date.now() + 60_000,
                saved: [],
                persist: vi.fn()
            })
        );

        expect(kind).toBe('validationRefused');
        expect(validate).toHaveBeenCalledTimes(1);
        expect(sign).not.toHaveBeenCalled();
    });
});
