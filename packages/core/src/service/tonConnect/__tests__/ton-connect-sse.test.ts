/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TonConnectError } from '../../../entries/exception';
import { SEND_TRANSACTION_ERROR_CODES, TonConnectAppRequest } from '../../../entries/tonConnect';
import type { IStorage } from '../../../Storage';
import type { AccountConnectionHttp } from '../connectionService';

/**
 * Tests for the `TonConnectSSE` class, in particular `handleMessage`
 * For an http bridge request we want to:
 *
 *   1. reject (via replyHttpBadRequestResponse) if the client session is unknown,
 *   2. reject if `checkTonConnectFromAndNetwork` fails (wrong from / wrong network),
 *   3. reject if selecting the wallet throws,
 *   4. only then forward the payload to `listeners.onRequest`.
 *
 * We pierce the SSE transport by mocking `subscribeTonConnect` — it captures
 * `handleMessage` so tests can invoke it directly.
 */

type HandleMessage = (params: TonConnectAppRequest<'http'>) => Promise<void>;

const mocks = vi.hoisted(() => ({
    getAccounts: vi.fn(),
    getActiveAccount: vi.fn(),
    setActiveAccountAndWalletByWalletId: vi.fn(async () => {}),
    getTonWalletConnections: vi.fn(),
    getWalletById: vi.fn(),
    checkTonConnectFromAndNetwork: vi.fn(),
    replyHttpBadRequestResponse: vi.fn(async () => {}),
    replyHttpDisconnectResponse: vi.fn(async () => {}),
    disconnectHttpAccountConnection: vi.fn(async () => {}),
    subscribeTonConnect: vi.fn(),
    getLastEventId: vi.fn(async () => undefined),
    sendEventToBridge: vi.fn(async () => {})
}));

vi.mock('../../accountsStorage', () => ({
    accountsStorage: () => ({
        getAccounts: mocks.getAccounts,
        getActiveAccount: mocks.getActiveAccount,
        setActiveAccountAndWalletByWalletId: mocks.setActiveAccountAndWalletByWalletId
    })
}));

vi.mock('../connectionService', () => ({
    getTonWalletConnections: mocks.getTonWalletConnections,
    disconnectHttpAccountConnection: mocks.disconnectHttpAccountConnection
}));

vi.mock('../../../entries/account', async () => {
    const actual = await vi.importActual<typeof import('../../../entries/account')>(
        '../../../entries/account'
    );
    return {
        ...actual,
        getWalletById: mocks.getWalletById
    };
});

vi.mock('../connectService', () => ({
    checkTonConnectFromAndNetwork: mocks.checkTonConnectFromAndNetwork
}));

vi.mock('../actionService', () => ({
    replyHttpBadRequestResponse: mocks.replyHttpBadRequestResponse,
    replyHttpDisconnectResponse: mocks.replyHttpDisconnectResponse
}));

vi.mock('../httpBridge', () => ({
    subscribeTonConnect: mocks.subscribeTonConnect,
    getLastEventId: mocks.getLastEventId,
    sendEventToBridge: mocks.sendEventToBridge
}));

vi.mock('../../../utils/common', async () => {
    const actual = await vi.importActual<typeof import('../../../utils/common')>(
        '../../../utils/common'
    );
    return {
        ...actual,
        delay: vi.fn(async () => {})
    };
});

const { TonConnectSSE } = await import('../ton-connect-sse');

const bridgeEndpoint = 'https://bridge.example.com';
const walletId = 'wallet-1';
const clientSessionId = 'abcd1234';

const makeConnection = (): AccountConnectionHttp => ({
    id: 'manifest.example.com',
    type: 'http',
    manifest: {
        url: 'https://example.com',
        name: 'Example',
        iconUrl: 'https://example.com/icon.png'
    },
    sessionKeyPair: { publicKey: 'pub', secretKey: 'sec' },
    clientSessionId,
    connectItems: []
});

const makeWallet = (rawAddress = '0:abc') => ({
    id: walletId,
    rawAddress,
    publicKey: 'public-key'
});

const makeSendTransactionRequest = (
    payload: Record<string, unknown> = { valid_until: 9999999999, messages: [] }
): TonConnectAppRequest<'http'> => ({
    connection: makeConnection(),
    request: {
        id: 'req-1',
        method: 'sendTransaction',
        params: [JSON.stringify(payload)]
    }
});

const makeSignDataRequest = (
    payload: Record<string, unknown> = { type: 'text', text: 'hello' }
): TonConnectAppRequest<'http'> => ({
    connection: makeConnection(),
    request: {
        id: 'req-2',
        method: 'signData',
        params: [JSON.stringify(payload)]
    }
});

const fakeStorage = {} as IStorage;

const setupSse = async ({
    onRequest = vi.fn(),
    onDisconnect = vi.fn()
}: {
    onRequest?: ReturnType<typeof vi.fn>;
    onDisconnect?: ReturnType<typeof vi.fn>;
} = {}) => {
    let capturedHandleMessage: HandleMessage | null = null;
    mocks.subscribeTonConnect.mockImplementation(({ handleMessage }) => {
        capturedHandleMessage = handleMessage;
        return () => {};
    });

    const sse = new TonConnectSSE({
        storage: fakeStorage,
        listeners: { onRequest, onDisconnect },
        bridgeEndpointFetcher: async () => bridgeEndpoint,
        system: { log: { info: vi.fn() } }
    });

    // wait for the constructor-triggered `reconnect()` -> `init()` -> `connect()` chain
    await vi.waitFor(() => {
        if (!capturedHandleMessage) throw new Error('handleMessage not captured yet');
    });

    return {
        sse,
        handleMessage: capturedHandleMessage!,
        onRequest,
        onDisconnect
    };
};

describe('TonConnectSSE.handleMessage', () => {
    beforeEach(() => {
        Object.values(mocks).forEach(fn => 'mockReset' in fn && fn.mockReset());
        mocks.getAccounts.mockResolvedValue([
            { allTonWallets: [{ id: walletId, publicKey: 'public-key' }] }
        ]);
        mocks.getTonWalletConnections.mockResolvedValue([makeConnection()]);
        mocks.getWalletById.mockReturnValue(makeWallet());
        mocks.checkTonConnectFromAndNetwork.mockResolvedValue(undefined);
        mocks.getActiveAccount.mockResolvedValue({ activeTonWallet: { id: walletId } });
        mocks.getLastEventId.mockResolvedValue(undefined);
    });

    describe('sendTransaction', () => {
        it('forwards to listeners.onRequest when validation passes', async () => {
            const { handleMessage, onRequest } = await setupSse();
            const payload = {
                valid_until: 9999999999,
                messages: [{ address: '0:dead', amount: '1' }]
            };

            await handleMessage(makeSendTransactionRequest(payload));

            expect(mocks.checkTonConnectFromAndNetwork).toHaveBeenCalledWith(
                fakeStorage,
                expect.objectContaining({ id: walletId }),
                payload
            );
            expect(onRequest).toHaveBeenCalledTimes(1);
            expect(onRequest).toHaveBeenCalledWith({
                connection: expect.objectContaining({ clientSessionId }),
                id: 'req-1',
                walletId,
                kind: 'sendTransaction',
                payload
            });
            expect(mocks.replyHttpBadRequestResponse).not.toHaveBeenCalled();
        });

        it('rejects the request and never calls listeners.onRequest when from/network check fails', async () => {
            mocks.checkTonConnectFromAndNetwork.mockRejectedValue(
                new TonConnectError(
                    'Invalid account provided',
                    SEND_TRANSACTION_ERROR_CODES.BAD_REQUEST_ERROR
                )
            );

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(
                makeSendTransactionRequest({
                    valid_until: 9999999999,
                    from: `0:${'d'.repeat(64)}`,
                    messages: []
                })
            );

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledTimes(1);
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'Invalid account provided',
                    bridgeEndpoint,
                    request: expect.objectContaining({ method: 'sendTransaction' })
                })
            );
        });

        it('rejects with a generic "Bad request" message for non-TonConnect errors', async () => {
            mocks.checkTonConnectFromAndNetwork.mockRejectedValue(new Error('boom'));

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSendTransactionRequest());

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Bad request' })
            );
        });

        it('rejects when the client session id is unknown (no wallet in dist map)', async () => {
            mocks.getWalletById.mockReturnValue(undefined);

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSendTransactionRequest());

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.checkTonConnectFromAndNetwork).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Unknown session' })
            );
        });

        it('rejects without calling onRequest when selectWallet throws', async () => {
            mocks.getActiveAccount.mockResolvedValue(null);

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSendTransactionRequest());

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Account not found' })
            );
        });
    });

    describe('payload schema', () => {
        it('rejects sendTransaction without valid_until', async () => {
            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSendTransactionRequest({ messages: [] }));

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.checkTonConnectFromAndNetwork).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Invalid payload schema' })
            );
        });

        it('rejects sendTransaction with malformed JSON', async () => {
            const { handleMessage, onRequest } = await setupSse();
            const request = makeSendTransactionRequest();
            request.request.params = ['{not json'];

            await handleMessage(request);

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Invalid payload schema' })
            );
        });

        it('rejects signData without text for type text', async () => {
            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSignDataRequest({ type: 'text' }));

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Invalid payload schema' })
            );
        });
    });

    describe('signData', () => {
        it('forwards to listeners.onRequest when validation passes', async () => {
            const { handleMessage, onRequest } = await setupSse();
            const payload = { type: 'text', text: 'hello' };

            await handleMessage(makeSignDataRequest(payload));

            expect(mocks.checkTonConnectFromAndNetwork).toHaveBeenCalledWith(
                fakeStorage,
                expect.objectContaining({ id: walletId }),
                payload
            );
            expect(onRequest).toHaveBeenCalledWith(
                expect.objectContaining({ kind: 'signData', walletId, payload })
            );
            expect(mocks.replyHttpBadRequestResponse).not.toHaveBeenCalled();
        });

        it('rejects when from does not match the wallet and never opens the prompt', async () => {
            mocks.checkTonConnectFromAndNetwork.mockRejectedValue(
                new TonConnectError(
                    'Invalid account provided',
                    SEND_TRANSACTION_ERROR_CODES.BAD_REQUEST_ERROR
                )
            );

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(
                makeSignDataRequest({
                    type: 'text',
                    text: 'hi',
                    from: `0:${'e'.repeat(64)}`
                })
            );

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'Invalid account provided',
                    request: expect.objectContaining({ method: 'signData' })
                })
            );
        });

        it('rejects with "Unknown session" when no wallet resolves for the client session id', async () => {
            mocks.getWalletById.mockReturnValue(undefined);

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSignDataRequest());

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Unknown session' })
            );
        });

        it('rejects with "Unknown session" when the session id is stored under several wallets', async () => {
            mocks.getAccounts.mockResolvedValue([
                {
                    allTonWallets: [
                        { id: walletId, publicKey: 'public-key' },
                        { id: 'wallet-2', publicKey: 'public-key' }
                    ]
                }
            ]);

            const { handleMessage, onRequest } = await setupSse();

            await handleMessage(makeSignDataRequest());

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.checkTonConnectFromAndNetwork).not.toHaveBeenCalled();
            expect(mocks.setActiveAccountAndWalletByWalletId).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'Unknown session' })
            );
        });
    });

    describe('multisig session', () => {
        const signerAddress = `0:${'b'.repeat(64)}`;
        const multisigAddress = `0:${'c'.repeat(64)}`;
        const signerSessionId = 'signer-session';

        // A multisig wallet is a bare contract: no publicKey and no version.
        const multisig = { id: walletId, rawAddress: multisigAddress };
        const signer = { id: 'wallet-signer', rawAddress: signerAddress, publicKey: 'public-key' };

        const makeAccount = (type: string, wallet: { id: string }) => ({
            type,
            allTonWallets: [wallet],
            getTonWallet: (id: string) => (id === wallet.id ? wallet : undefined)
        });
        const multisigAccount = makeAccount('ton-multisig', multisig);
        const signerAccount = makeAccount('mnemonic', signer);

        const requests = [
            {
                method: 'sendTransaction',
                make: (extra: Record<string, unknown> = {}) =>
                    makeSendTransactionRequest({
                        valid_until: 9999999999,
                        messages: [],
                        ...extra
                    })
            },
            {
                method: 'signData',
                make: (extra: Record<string, unknown> = {}) =>
                    makeSignDataRequest({ type: 'text', text: 'hello', ...extra })
            }
        ];

        beforeEach(async () => {
            const { getWalletById } = await vi.importActual<
                typeof import('../../../entries/account')
            >('../../../entries/account');
            const { checkTonConnectFromAndNetwork } = await vi.importActual<
                typeof import('../connectService')
            >('../connectService');
            mocks.getWalletById.mockImplementation(getWalletById);
            mocks.checkTonConnectFromAndNetwork.mockImplementation(checkTonConnectFromAndNetwork);

            mocks.getAccounts.mockResolvedValue([signerAccount, multisigAccount]);
            mocks.getTonWalletConnections.mockImplementation(async (_, wallet) => [
                wallet.id === multisig.id
                    ? makeConnection()
                    : { ...makeConnection(), clientSessionId: signerSessionId }
            ]);
            mocks.getActiveAccount.mockResolvedValue({ activeTonWallet: signer });
        });

        describe.each(requests)('$method', ({ method, make }) => {
            it('resolves to the multisig wallet, not to the active wallet', async () => {
                const { handleMessage, onRequest } = await setupSse();

                await handleMessage(make({ from: multisigAddress, network: '-239' }));

                expect(mocks.replyHttpBadRequestResponse).not.toHaveBeenCalled();
                expect(mocks.setActiveAccountAndWalletByWalletId).toHaveBeenCalledWith(walletId);
                expect(onRequest).toHaveBeenCalledWith(
                    expect.objectContaining({ kind: method, walletId })
                );
            });

            it('resolves without from and network', async () => {
                const { handleMessage, onRequest } = await setupSse();

                await handleMessage(make());

                expect(onRequest).toHaveBeenCalledWith(expect.objectContaining({ walletId }));
            });

            it('resolves the session of the signer to the signer', async () => {
                const { handleMessage, onRequest } = await setupSse();
                const request = make();
                request.connection.clientSessionId = signerSessionId;

                await handleMessage(request);

                expect(onRequest).toHaveBeenCalledWith(
                    expect.objectContaining({ walletId: signer.id })
                );
            });

            it.each([
                ['the signer address', { from: signerAddress }, 'Invalid account provided'],
                [
                    'an unrelated address',
                    { from: `0:${'d'.repeat(64)}` },
                    'Invalid account provided'
                ],
                ['the testnet network', { network: '-3' }, 'Invalid network provided']
            ])('rejects %s', async (_, extra, message) => {
                const { handleMessage, onRequest } = await setupSse();

                await handleMessage(make(extra));

                expect(onRequest).not.toHaveBeenCalled();
                expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                    expect.objectContaining({ message })
                );
            });

            it.each([
                ['no wallet owns the session id', () => 'foreign-session'],
                [
                    'the session wallet is not stored any more',
                    () => {
                        mocks.getAccounts.mockResolvedValue([signerAccount]);
                        return clientSessionId;
                    }
                ]
            ])('rejects with "Unknown session" when %s', async (_, arrange) => {
                const { handleMessage, onRequest } = await setupSse();
                const request = make();
                request.connection.clientSessionId = arrange();

                await handleMessage(request);

                expect(onRequest).not.toHaveBeenCalled();
                expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                    expect.objectContaining({ message: 'Unknown session' })
                );
            });
        });
    });

    describe('unknown methods', () => {
        it('responds with a default bad request for unsupported methods', async () => {
            const { handleMessage, onRequest } = await setupSse();

            await handleMessage({
                connection: makeConnection(),
                request: {
                    id: 'req-x',
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    method: 'unsupportedMethod' as any,
                    params: ['{}']
                }
            } as TonConnectAppRequest<'http'>);

            expect(onRequest).not.toHaveBeenCalled();
            expect(mocks.checkTonConnectFromAndNetwork).not.toHaveBeenCalled();
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledTimes(1);
            expect(mocks.replyHttpBadRequestResponse).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: undefined,
                    bridgeEndpoint,
                    request: expect.objectContaining({ method: 'unsupportedMethod' })
                })
            );
        });
    });
});
