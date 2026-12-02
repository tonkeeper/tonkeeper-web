/* eslint-disable import/no-extraneous-dependencies */
import type { ProposalTypes } from '@walletconnect/types';
import { buildApprovedNamespaces } from '@walletconnect/utils';
import { encodeBase58 } from 'ethers';
import { describe, expect, it, vi } from 'vitest';

import { AppKey } from '../../../Keys';
import { MemoryStorage } from '../../../Storage';
import { AccountMultichain } from '../../../entries/account';
import { WalletVersion } from '../../../entries/wallet';
import { WalletConnectService } from '../walletConnectService';
import {
    buildSupportedNamespaces,
    networkOfCaipChain,
    proposalNetworks,
    sessionAddressesOn,
    sessionNetworks
} from '../wcChains';
import { decodeSessionRequest } from '../wcRequestTypes';
import { WalletConnectStorage } from '../wcStorageAdapter';
import { isWalletConnectRedirectUrl, parseWalletConnectUri } from '../wcUri';
import {
    OWNER,
    addressBytes,
    contract,
    lf,
    rawData,
    transferContract,
    tronTransaction
} from '../../tron-blockchain/__tests__/tron-transaction-fixtures';

const WC_URI =
    'wc:aff5b1122b7654895b5a08e5f0e1a20a0e0f80c2ba0ad3540c0c8dbef9ce8e50@2?relay-protocol=irn&symKey=587a5484cf7c17e64f269d21f129d1e14ddbtestc39fb51f9160cd6542bf7c46';

describe('parseWalletConnectUri', () => {
    it('accepts a raw wc: v2 URI, tolerating whitespace and wc://', () => {
        expect(parseWalletConnectUri(WC_URI)).toBe(WC_URI);
        expect(parseWalletConnectUri(`  ${WC_URI}\n`)).toBe(WC_URI);
        expect(parseWalletConnectUri(WC_URI.replace('wc:', 'wc://'))).toBe(WC_URI);
    });

    it('unwraps a uri query parameter', () => {
        const wrapped = `https://wallet.tonkeeper.com/wc?uri=${encodeURIComponent(WC_URI)}`;
        expect(parseWalletConnectUri(wrapped)).toBe(WC_URI);
        expect(parseWalletConnectUri(`tonkeeper://wc?uri=${encodeURIComponent(WC_URI)}`)).toBe(
            WC_URI
        );
    });

    it('rejects non-WalletConnect input', () => {
        expect(parseWalletConnectUri('https://getgems.io')).toBeNull();
        expect(parseWalletConnectUri('tc://?v=2&id=abc&r=%7B%7D')).toBeNull();
        expect(parseWalletConnectUri('wc:tooshort@2?x=1')).toBeNull();
        expect(parseWalletConnectUri('wc:' + 'a'.repeat(64) + '@1?x=1')).toBeNull();
        expect(parseWalletConnectUri('')).toBeNull();
    });
});

describe('isWalletConnectRedirectUrl', () => {
    it('recognizes redirect-back links that carry no pairing uri', () => {
        expect(isWalletConnectRedirectUrl('tonkeeper://wc?requestId=1&sessionTopic=abc')).toBe(
            true
        );
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wc')).toBe(true);
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wc/?x=1')).toBe(true);
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wc?wc_ev=ev&topic=t')).toBe(
            true
        );
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wc/session/request')).toBe(
            true
        );
        expect(isWalletConnectRedirectUrl('tonkeeper://wc')).toBe(true);
    });

    it('does not swallow links that carry a uri parameter, even a malformed one', () => {
        expect(
            isWalletConnectRedirectUrl(
                `https://app.tonkeeper.com/wc?uri=${encodeURIComponent(WC_URI)}`
            )
        ).toBe(false);
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wc?uri=garbage')).toBe(false);
    });

    it('ignores unrelated links', () => {
        expect(isWalletConnectRedirectUrl('https://getgems.io')).toBe(false);
        expect(isWalletConnectRedirectUrl('https://app.tonkeeper.com/wcx')).toBe(false);
        expect(isWalletConnectRedirectUrl('not a url')).toBe(false);
        expect(isWalletConnectRedirectUrl(WC_URI)).toBe(false);
    });
});

const EVM_ADDRESS = '0x8ba1f109551bD432803012645Ac136ddd64DBA72';
const TRON_ADDRESS = 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8';
const SOL_ADDRESS = 'DRpbCBMxVnDK7maPM5tGv6MvB3v1sRMC86PZ8okm21hy';
const SOL_MAINNET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
const SOL_MAINNET_LEGACY = 'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ';

const makeAccount = (chains: ('evm' | 'tron' | 'sol')[] = ['evm', 'tron']) =>
    new AccountMultichain(
        'test-account',
        'Test',
        '🧪',
        { kind: 'password', encryptedSecret: '' },
        ['ton', ...chains],
        {
            ton: 'ton-wallet',
            ...(chains.includes('evm') ? { evm: 'evm-wallet' } : {}),
            ...(chains.includes('tron') ? { tron: 'tron-wallet' } : {}),
            ...(chains.includes('sol') ? { sol: 'sol-wallet' } : {})
        },
        [
            {
                id: 'ton-wallet',
                rawAddress: '0:0000000000000000000000000000000000000000000000000000000000000000',
                publicKey: '00'.repeat(32),
                version: WalletVersion.V5R1
            },
            ...(chains.includes('evm')
                ? [
                      {
                          id: 'evm-wallet',
                          chain: 'evm' as const,
                          rawAddress: EVM_ADDRESS,
                          publicKey: '04'.repeat(33),
                          derivationPath: "m/44'/60'/0'/0/0"
                      }
                  ]
                : []),
            ...(chains.includes('tron')
                ? [
                      {
                          id: 'tron-wallet',
                          chain: 'tron' as const,
                          rawAddress: TRON_ADDRESS,
                          publicKey: '02'.repeat(33),
                          derivationPath: "m/44'/195'/0'/0/0"
                      }
                  ]
                : []),
            ...(chains.includes('sol')
                ? [
                      {
                          id: 'sol-wallet',
                          chain: 'sol' as const,
                          rawAddress: SOL_ADDRESS,
                          publicKey: 'ab'.repeat(32),
                          derivationPath: "m/44'/501'/0'/0'"
                      }
                  ]
                : [])
        ]
    );

const proposalWith = (
    requiredNamespaces: ProposalTypes.RequiredNamespaces,
    optionalNamespaces: ProposalTypes.OptionalNamespaces = {}
) => ({
    id: 1,
    relays: [{ protocol: 'irn' }],
    proposer: {
        publicKey: '00',
        metadata: { name: '', description: '', url: '', icons: [] }
    },
    expiryTimestamp: 0,
    pairingTopic: '00',
    requiredNamespaces,
    optionalNamespaces
});

describe('buildSupportedNamespaces', () => {
    it('offers every eip155 chain from the single EVM wallet plus tron', () => {
        const namespaces = buildSupportedNamespaces(makeAccount());

        expect(namespaces.eip155.chains).toEqual([
            'eip155:1',
            'eip155:56',
            'eip155:42161',
            'eip155:4663',
            'eip155:137',
            'eip155:8453',
            'eip155:43114'
        ]);
        expect(namespaces.eip155.accounts).toContain(`eip155:1:${EVM_ADDRESS}`);
        expect(namespaces.eip155.methods).toContain('eth_sendTransaction');
        expect(namespaces.tron.accounts).toEqual([`tron:0x2b6653dc:${TRON_ADDRESS}`]);
        expect(namespaces.tron.methods).toEqual(['tron_signMessage', 'tron_signTransaction']);
    });

    it('omits namespaces for chains the account has no wallet on', () => {
        const namespaces = buildSupportedNamespaces(makeAccount(['evm']));

        expect(namespaces.eip155).toBeDefined();
        expect(namespaces.tron).toBeUndefined();
        expect(namespaces.solana).toBeUndefined();
    });

    it('offers the Solana wallet under both mainnet identifiers', () => {
        const namespaces = buildSupportedNamespaces(makeAccount(['sol']));

        expect(namespaces.solana.accounts).toEqual([
            `${SOL_MAINNET}:${SOL_ADDRESS}`,
            `${SOL_MAINNET_LEGACY}:${SOL_ADDRESS}`
        ]);
        expect(namespaces.solana.methods).toContain('solana_signAndSendTransaction');
    });

    it('approves a Solana proposal only under the identifier the dApp requested', () => {
        const approved = buildApprovedNamespaces({
            proposal: proposalWith({
                solana: {
                    chains: [SOL_MAINNET_LEGACY],
                    methods: ['solana_signMessage', 'solana_signTransaction'],
                    events: []
                }
            }),
            supportedNamespaces: buildSupportedNamespaces(makeAccount(['sol']))
        });

        expect(approved.solana.accounts).toEqual([`${SOL_MAINNET_LEGACY}:${SOL_ADDRESS}`]);
    });

    it('satisfies buildApprovedNamespaces for an eip155 proposal', () => {
        const approved = buildApprovedNamespaces({
            proposal: {
                id: 1,
                relays: [{ protocol: 'irn' }],
                proposer: {
                    publicKey: '00',
                    metadata: { name: '', description: '', url: '', icons: [] }
                },
                expiryTimestamp: 0,
                pairingTopic: '00',
                requiredNamespaces: {
                    eip155: {
                        chains: ['eip155:1'],
                        methods: ['personal_sign', 'eth_sendTransaction'],
                        events: ['chainChanged']
                    }
                },
                optionalNamespaces: {}
            },
            supportedNamespaces: buildSupportedNamespaces(makeAccount())
        });

        expect(approved.eip155.accounts).toContain(`eip155:1:${EVM_ADDRESS}`);
    });
});

describe('proposalNetworks', () => {
    it('grants Solana for the legacy identifier and CAIP-keyed namespaces', () => {
        const account = makeAccount(['evm', 'sol']);

        expect(
            proposalNetworks(
                {
                    requiredNamespaces: { solana: { chains: [SOL_MAINNET_LEGACY] } },
                    optionalNamespaces: { 'eip155:137': {} }
                },
                account
            )
        ).toEqual(['sol', 'polygon']);
    });

    it('grants nothing on a network the account has no wallet on', () => {
        expect(
            proposalNetworks(
                { requiredNamespaces: { solana: { chains: [SOL_MAINNET] } } },
                makeAccount()
            )
        ).toEqual([]);
    });
});

describe('sessionNetworks', () => {
    it('derives granted network codes from namespace accounts in stable order', () => {
        expect(
            sessionNetworks({
                tron: { accounts: [`tron:0x2b6653dc:${TRON_ADDRESS}`] },
                eip155: {
                    accounts: [`eip155:56:${EVM_ADDRESS}`, `eip155:1:${EVM_ADDRESS}`]
                },
                solana: { accounts: [`${SOL_MAINNET_LEGACY}:${SOL_ADDRESS}`] }
            })
        ).toEqual(['eth', 'bsc', 'sol', 'tron']);
    });

    it('resolves CAIP chains back to network codes', () => {
        expect(networkOfCaipChain('eip155:8453')).toBe('base');
        expect(networkOfCaipChain('eip155:137')).toBe('polygon');
        expect(networkOfCaipChain('eip155:43114')).toBe('avax');
        expect(networkOfCaipChain('eip155:4663')).toBe('robinhood');
        expect(networkOfCaipChain('eip155:10')).toBeUndefined();
    });

    it('matches Solana identifiers case-sensitively', () => {
        expect(networkOfCaipChain(SOL_MAINNET)).toBe('sol');
        expect(networkOfCaipChain(SOL_MAINNET_LEGACY)).toBe('sol');
        expect(networkOfCaipChain(SOL_MAINNET.toLowerCase())).toBeUndefined();
    });
});

describe('sessionAddressesOn', () => {
    it('collects the session addresses of every identifier of the network once', () => {
        expect(
            sessionAddressesOn(
                {
                    solana: {
                        accounts: [
                            `${SOL_MAINNET}:${SOL_ADDRESS}`,
                            `${SOL_MAINNET_LEGACY}:${SOL_ADDRESS}`
                        ]
                    },
                    eip155: { accounts: [`eip155:1:${EVM_ADDRESS}`] }
                },
                'sol'
            )
        ).toEqual([SOL_ADDRESS]);
    });
});

const requestEvent = (
    method: string,
    params: unknown,
    chainId = 'eip155:1',
    { id = 42, topic = 'topic-1' }: { id?: number; topic?: string } = {}
) => ({
    id,
    topic,
    params: { request: { method, params }, chainId },
    verifyContext: {
        verified: { origin: 'https://app.uniswap.org', validation: 'VALID' as const }
    }
});

describe('decodeSessionRequest', () => {
    it('decodes personal_sign with [message, address] order', () => {
        const result = decodeSessionRequest(
            requestEvent('personal_sign', ['0xdeadbeef', EVM_ADDRESS])
        );

        expect(result).toMatchObject({
            ok: true,
            payload: {
                kind: 'personal_sign',
                message: '0xdeadbeef',
                address: EVM_ADDRESS,
                network: 'eth',
                verification: { validation: 'VALID', isScam: false }
            }
        });
    });

    it('decodes eth_signTypedData_v4 with a JSON string payload', () => {
        const typedData = {
            types: { EIP712Domain: [], Mail: [{ name: 'contents', type: 'string' }] },
            primaryType: 'Mail',
            domain: { name: 'Mail' },
            message: { contents: 'Hello, Bob!' }
        };
        const result = decodeSessionRequest(
            requestEvent('eth_signTypedData_v4', [EVM_ADDRESS, JSON.stringify(typedData)])
        );

        expect(result).toMatchObject({
            ok: true,
            payload: { kind: 'eth_signTypedData_v4', address: EVM_ADDRESS }
        });
        if (result.ok && result.payload.kind === 'eth_signTypedData_v4') {
            expect(result.payload.typedData.primaryType).toBe('Mail');
        }
    });

    describe('eth_signTypedData_v4 domain chain id', () => {
        const typedDataWithDomain = (domain: unknown) => ({
            types: { Mail: [{ name: 'contents', type: 'string' }] },
            primaryType: 'Mail',
            domain,
            message: { contents: 'Hello, Bob!' }
        });
        const decodeOn = (chainId: string, typedData: unknown) =>
            decodeSessionRequest(
                requestEvent('eth_signTypedData_v4', [EVM_ADDRESS, typedData], chainId)
            );

        it.each([56, '0x38', '0X38', '56'])('accepts chainId %p on eip155:56', chainId => {
            expect(decodeOn('eip155:56', typedDataWithDomain({ chainId }))).toMatchObject({
                ok: true,
                payload: { kind: 'eth_signTypedData_v4', network: 'bsc' }
            });
        });

        it('accepts a domain without chainId', () => {
            expect(decodeOn('eip155:1', typedDataWithDomain({ name: 'Mail' }))).toMatchObject({
                ok: true
            });
            expect(decodeOn('eip155:1', typedDataWithDomain({ chainId: null }))).toMatchObject({
                ok: true
            });
        });

        it.each([1, '0x1', '1', 8453])('rejects chainId %p on eip155:56', chainId => {
            expect(decodeOn('eip155:56', typedDataWithDomain({ chainId }))).toEqual({
                ok: false,
                error: 'unsupported_chain'
            });
        });

        it.each([{ value: 56 }, [56], 'abc', '', '0x', '-56', ' 56', 56.5, -1, true])(
            'rejects malformed chainId %p',
            chainId => {
                expect(decodeOn('eip155:56', typedDataWithDomain({ chainId }))).toEqual({
                    ok: false,
                    error: 'unsupported_chain'
                });
            }
        );

        it('checks the chainId that survives duplicate keys', () => {
            const raw =
                '{"types":{"Mail":[{"name":"contents","type":"string"}]},"primaryType":"Mail",' +
                '"domain":{"chainId":56,"chainId":1},"message":{"contents":"Hello"}}';
            expect(decodeOn('eip155:56', raw)).toEqual({ ok: false, error: 'unsupported_chain' });
        });

        it('rejects typed data without a domain object', () => {
            expect(decodeOn('eip155:1', typedDataWithDomain(undefined))).toEqual({
                ok: false,
                error: 'invalid_params'
            });
            expect(decodeOn('eip155:1', typedDataWithDomain('0x1'))).toEqual({
                ok: false,
                error: 'invalid_params'
            });
        });
    });

    it('decodes eth_sendTransaction taking the address from tx.from', () => {
        const result = decodeSessionRequest(
            requestEvent(
                'eth_sendTransaction',
                [
                    {
                        from: EVM_ADDRESS,
                        to: '0x1111111111111111111111111111111111111111',
                        value: '0x0'
                    }
                ],
                'eip155:8453'
            )
        );

        expect(result).toMatchObject({
            ok: true,
            payload: { kind: 'eth_sendTransaction', address: EVM_ADDRESS, network: 'base' }
        });
    });

    it('decodes tron methods in both positional and object form', () => {
        const objectForm = decodeSessionRequest(
            requestEvent(
                'tron_signMessage',
                { address: TRON_ADDRESS, message: 'hello' },
                'tron:0x2b6653dc'
            )
        );
        const arrayForm = decodeSessionRequest(
            requestEvent(
                'tron_signMessage',
                [{ address: TRON_ADDRESS, message: 'hello' }],
                'tron:0x2b6653dc'
            )
        );

        for (const result of [objectForm, arrayForm]) {
            expect(result).toMatchObject({
                ok: true,
                payload: { kind: 'tron_signMessage', address: TRON_ADDRESS, network: 'tron' }
            });
        }
    });

    it('accepts a tron_signTransaction the account can sign and refuses the rest', () => {
        const single = tronTransaction(rawData([transferContract()]));
        const double = tronTransaction(rawData([transferContract(), transferContract()]));
        const permissionUpdate = tronTransaction(
            rawData([
                contract(
                    46,
                    'type.googleapis.com/protocol.AccountPermissionUpdateContract',
                    lf(1, addressBytes(OWNER))
                )
            ])
        );
        const decode = (transaction: unknown, address = OWNER) =>
            decodeSessionRequest(
                requestEvent('tron_signTransaction', { address, transaction }, 'tron:0x2b6653dc')
            );

        expect(decode(single)).toMatchObject({
            ok: true,
            payload: { kind: 'tron_signTransaction', address: OWNER }
        });
        expect(decode(single, TRON_ADDRESS)).toEqual({ ok: false, error: 'invalid_params' });
        expect(decode(permissionUpdate)).toMatchObject({ ok: true });
        expect(decode(double)).toEqual({ ok: false, error: 'invalid_params' });
        expect(decode({ ...single, txID: '00'.repeat(32) })).toEqual({
            ok: false,
            error: 'invalid_params'
        });
    });

    it('rejects unsupported methods, chains, and malformed params', () => {
        expect(decodeSessionRequest(requestEvent('wallet_watchAsset', []))).toEqual({
            ok: false,
            error: 'unsupported_method'
        });
        expect(
            decodeSessionRequest(requestEvent('personal_sign', ['0x00', EVM_ADDRESS], 'eip155:10'))
        ).toEqual({ ok: false, error: 'unsupported_chain' });
        expect(decodeSessionRequest(requestEvent('personal_sign', 'not-an-array'))).toEqual({
            ok: false,
            error: 'invalid_params'
        });
        expect(decodeSessionRequest(requestEvent('eth_sendTransaction', [{ to: '0x11' }]))).toEqual(
            {
                ok: false,
                error: 'invalid_params'
            }
        );
    });
});

describe('decodeSessionRequest for Solana', () => {
    const solanaEvent = (method: string, params: unknown, chainId = SOL_MAINNET) =>
        requestEvent(method, params, chainId);
    const TX = 'AQABAg==';

    it('decodes a base58 message with or without a pubkey', () => {
        expect(
            decodeSessionRequest(
                solanaEvent('solana_signMessage', { pubkey: SOL_ADDRESS, message: '3yZe7d' })
            )
        ).toMatchObject({
            ok: true,
            payload: { kind: 'solana_signMessage', network: 'sol', address: SOL_ADDRESS }
        });
        expect(
            decodeSessionRequest(
                solanaEvent('solana_signMessage', { message: '3yZe7d' }, SOL_MAINNET_LEGACY)
            )
        ).toMatchObject({ ok: true, payload: { address: '', network: 'sol' } });
    });

    it('rejects a message that is not base58', () => {
        expect(
            decodeSessionRequest(solanaEvent('solana_signMessage', { message: '0OIl' }))
        ).toEqual({ ok: false, error: 'invalid_params' });
        expect(decodeSessionRequest(solanaEvent('solana_signMessage', { message: '' }))).toEqual({
            ok: false,
            error: 'invalid_params'
        });
    });

    it('signs only plain text: transaction messages and other bytes are refused', () => {
        const key = new Uint8Array(32).fill(7);
        const legacyMessage = new Uint8Array([1, 0, 1, 2, ...key, ...key]);
        const versionedMessage = new Uint8Array([0x80, ...legacyMessage]);
        const refused = [
            encodeBase58(legacyMessage),
            encodeBase58(versionedMessage),
            encodeBase58(new Uint8Array([0xff, 0xfe])),
            encodeBase58(new TextEncoder().encode('\u0001hi')),
            '18wr'
        ];
        for (const message of refused) {
            expect(decodeSessionRequest(solanaEvent('solana_signMessage', { message }))).toEqual({
                ok: false,
                error: 'invalid_params'
            });
        }
        expect(
            decodeSessionRequest(
                solanaEvent('solana_signMessage', {
                    message: encodeBase58(
                        new TextEncoder().encode('Sign in to example.com\nNonce: 42 ✓')
                    )
                })
            )
        ).toMatchObject({ ok: true, payload: { kind: 'solana_signMessage' } });
    });

    it('decodes base64 transactions and refuses anything else', () => {
        expect(
            decodeSessionRequest(solanaEvent('solana_signAndSendTransaction', { transaction: TX }))
        ).toMatchObject({
            ok: true,
            payload: { kind: 'solana_signAndSendTransaction', transaction: TX }
        });
        expect(
            decodeSessionRequest(solanaEvent('solana_signTransaction', { transaction: '%%' }))
        ).toEqual({ ok: false, error: 'invalid_params' });
        expect(
            decodeSessionRequest(solanaEvent('solana_signAllTransactions', { transactions: [] }))
        ).toEqual({ ok: false, error: 'invalid_params' });
        expect(
            decodeSessionRequest(
                solanaEvent('solana_signAllTransactions', { transactions: [TX, TX] })
            )
        ).toMatchObject({ ok: true, payload: { transactions: [TX, TX] } });
    });

    it('keeps Solana methods on the Solana network and others off it', () => {
        expect(
            decodeSessionRequest(requestEvent('solana_signMessage', { message: '3yZe7d' }))
        ).toEqual({ ok: false, error: 'unsupported_method' });
        expect(decodeSessionRequest(solanaEvent('personal_sign', ['0x00', EVM_ADDRESS]))).toEqual({
            ok: false,
            error: 'unsupported_method'
        });
    });
});

describe('WalletConnectStorage', () => {
    it('persists the whole map under AppKey.WALLET_CONNECT and reads it back', async () => {
        const backing = new MemoryStorage();
        const storage = new WalletConnectStorage(backing);

        await storage.setItem('wc@2:core:pairing', [{ topic: 't1' }]);
        await storage.setItem('wc@2:client:session', [{ topic: 't2' }]);
        await storage.removeItem('wc@2:core:pairing');

        expect(await storage.getKeys()).toEqual(['wc@2:client:session']);
        expect(await storage.getItem('wc@2:client:session')).toEqual([{ topic: 't2' }]);
        expect(await storage.getItem('missing')).toBeUndefined();

        const fresh = new WalletConnectStorage(backing);
        expect(await fresh.getEntries()).toEqual([['wc@2:client:session', [{ topic: 't2' }]]]);
        expect(backing.storage[AppKey.WALLET_CONNECT]).toBeDefined();
    });

    it('hands storage a JSON copy that structured clone accepts', async () => {
        const backing = new MemoryStorage();
        const set = backing.set.bind(backing);
        backing.set = async <R>(key: string, value: R) => set(key, structuredClone(value));
        const storage = new WalletConnectStorage(backing);

        // Telemetry events keep their methods on the stored record.
        await storage.setItem('wc@2:core:0.1//event-client', [
            { eventId: 'e1', addTrace: () => undefined, setError: () => undefined }
        ]);

        expect(backing.storage[AppKey.WALLET_CONNECT]).toEqual({
            'wc@2:core:0.1//event-client': [{ eventId: 'e1' }]
        });
    });

    it('keeps writing after a write fails', async () => {
        const backing = new MemoryStorage();
        const set = backing.set.bind(backing);
        let failNext = true;
        backing.set = async <R>(key: string, value: R) => {
            if (failNext) {
                failNext = false;
                throw new Error('write failed');
            }
            return set(key, value);
        };
        const storage = new WalletConnectStorage(backing);

        await expect(storage.setItem('a', 1)).rejects.toThrow('write failed');
        await storage.setItem('b', 2);

        expect(backing.storage[AppKey.WALLET_CONNECT]).toEqual({ a: 1, b: 2 });
    });

    it('serializes concurrent writes without losing entries', async () => {
        const storage = new WalletConnectStorage(new MemoryStorage());

        await Promise.all(Array.from({ length: 20 }, (_, i) => storage.setItem(`key-${i}`, i)));

        expect((await storage.getKeys()).length).toBe(20);
    });
});

describe('WalletConnectService session request queue', () => {
    const signEvent = (ids: { id?: number; topic?: string }) =>
        requestEvent('personal_sign', ['0xdeadbeef', EVM_ADDRESS], 'eip155:1', ids);

    const createService = () => {
        const service = new WalletConnectService();
        const internals = service as unknown as {
            walletKit: unknown;
            onSessionRequest(event: unknown): void;
        };
        internals.walletKit = { respondSessionRequest: vi.fn().mockResolvedValue(undefined) };
        const onRequest = (event: ReturnType<typeof signEvent>) =>
            internals.onSessionRequest(event);
        const queue = () => service.pendingRequestsSnapshot().map(r => `${r.topic}#${r.id}`);
        return { service, onRequest, queue };
    };

    it('drops a request re-sent with the same topic and id', () => {
        const { onRequest, queue } = createService();

        onRequest(signEvent({ id: 1 }));
        onRequest(signEvent({ id: 1 }));

        expect(queue()).toEqual(['topic-1#1']);
    });

    it('queues distinct requests in arrival order', () => {
        const { onRequest, queue } = createService();

        onRequest(signEvent({ id: 1 }));
        onRequest(signEvent({ id: 2 }));
        onRequest(signEvent({ id: 1, topic: 'topic-2' }));
        onRequest(signEvent({ id: 2 }));

        expect(queue()).toEqual(['topic-1#1', 'topic-1#2', 'topic-2#1']);
    });

    it('shows an answered request again when WalletKit re-emits it', async () => {
        const { service, onRequest, queue } = createService();

        onRequest(signEvent({ id: 1 }));
        onRequest(signEvent({ id: 1, topic: 'topic-2' }));
        await service.respondSuccess('topic-1', 1, '0xsig');
        expect(queue()).toEqual(['topic-2#1']);

        onRequest(signEvent({ id: 1 }));
        expect(queue()).toEqual(['topic-2#1', 'topic-1#1']);
    });
});
