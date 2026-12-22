/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CrossSwapAsset } from '../SwapService';
import {
    buildCrossSwapQuoteRequest,
    crossSwapQuoteRequestOptions,
    decodeCrossSwapJson,
    encodeCrossSwapJson,
    fetchCrossSwapAssets,
    fetchCrossSwapConfig,
    normalizeCrossSwapAsset,
    crossSwapQuoteRefreshDelay,
    preferredCrossSwapRoute,
    prepareCrossSwapRoute,
    supportsExactOutput
} from '../SwapService';
import type { CrossSwapQuotedRoute } from '../../swapsApiGenerated';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('cross-chain JSON conversion', () => {
    it('decodes production response keys for generated models, including nested routes', () => {
        expect(
            decodeCrossSwapJson({
                asset_id: 'ton/mainnet/coin',
                chain_family: 'TON',
                supported_aggregators: ['omniston'],
                routes: [{ route_id: 'route-1', destination_amount: '100' }]
            })
        ).toEqual({
            assetId: 'ton/mainnet/coin',
            chainFamily: 'TON',
            supportedAggregators: ['omniston'],
            routes: [{ routeId: 'route-1', destinationAmount: '100' }]
        });
    });

    it('encodes generated request models using the backend contract', () => {
        expect(
            encodeCrossSwapJson({
                sourceAsset: 'ton/mainnet/coin',
                destinationAsset: 'btc/mainnet/coin',
                slippageBps: 100,
                exactType: 'exact_input'
            })
        ).toEqual({
            source_asset: 'ton/mainnet/coin',
            destination_asset: 'btc/mainnet/coin',
            slippage_bps: 100,
            exact_type: 'exact_input'
        });
    });
});

describe('normalizeCrossSwapAsset', () => {
    it('loads the production response shape through the generated client', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(
                JSON.stringify({
                    assets: [
                        {
                            asset_id: 'ton/mainnet/coin',
                            chain_family: 'TON',
                            symbol: 'TON',
                            name: 'Toncoin',
                            decimals: 9,
                            supported_aggregators: ['omniston']
                        }
                    ]
                }),
                { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
            )
        );
        vi.stubGlobal('fetch', fetchMock);

        const assets = await fetchCrossSwapAssets(
            'https://swap.tonkeeper.com',
            { limit: 1000 },
            { platform: 'web' }
        );

        expect(assets[0]).toMatchObject({
            assetId: 'ton/mainnet/coin',
            chainId: 'ton/mainnet',
            chainFamily: 'TON',
            supportedAggregators: ['omniston']
        });
        expect(fetchMock).toHaveBeenCalledWith(
            'https://swap.tonkeeper.com/v2/crosschain/assets?limit=1000&platform=web',
            expect.any(Object)
        );
    });

    it('derives chainId from the canonical assetId', () => {
        const asset = {
            assetId: 'eth/mainnet/erc20/0x1234',
            chainFamily: 'EVM',
            symbol: 'TEST',
            name: 'Test token',
            decimals: 18,
            supportedAggregators: ['swapsxyz']
        } as unknown as CrossSwapAsset;

        expect(normalizeCrossSwapAsset(asset).chainId).toBe('eth/mainnet');
    });
});

describe('fetchCrossSwapConfig', () => {
    const usdt = {
        asset_id: 'eth/mainnet/token/0xdac17f958d2ee523a2206206994597c13d831ec7',
        chain_family: 'EVM',
        symbol: 'USDT',
        name: 'Tether USD',
        decimals: 6,
        supported_aggregators: ['swapsxyz']
    };
    const hakka = {
        asset_id: 'eth/mainnet/token/0x0e29e5abbb5fd88e28b2d355774e73bd47de3bcd',
        chain_family: 'EVM',
        symbol: 'HAKKA',
        name: 'Hakka.Finance',
        decimals: 18,
        supported_aggregators: ['swapsxyz']
    };

    it('pins the tapped side and returns both assets of the backend pair', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(
                JSON.stringify({
                    slippages: {
                        eth: { options_bps: [50, 100, 300], default_bps: 100 },
                        ton: { options_bps: [10, 50, 100], default_bps: 50 },
                        broken: { options_bps: 'nope', default_bps: 100 }
                    },
                    swap_pair: {
                        source_asset_id: usdt.asset_id,
                        destination_asset_id: hakka.asset_id,
                        source_asset: usdt,
                        destination_asset: hakka
                    }
                }),
                { headers: { 'Content-Type': 'application/json' } }
            )
        );
        vi.stubGlobal('fetch', fetchMock);

        const config = await fetchCrossSwapConfig(
            'https://swap.tonkeeper.com/',
            'wallet-1',
            { toAssetId: hakka.asset_id },
            { platform: 'web' }
        );

        expect(config.defaultPair.sourceAsset).toMatchObject({
            symbol: 'USDT',
            chainId: 'eth/mainnet'
        });
        expect(config.defaultPair.destinationAsset).toMatchObject({
            symbol: 'HAKKA',
            chainId: 'eth/mainnet'
        });
        expect(config.slippages).toEqual({
            eth: { optionsBps: [50, 100, 300], defaultBps: 100 },
            ton: { optionsBps: [10, 50, 100], defaultBps: 50 }
        });
        expect(fetchMock).toHaveBeenCalledWith(
            `https://swap.tonkeeper.com/v2/crosschain/wallet-1/config?to_asset_id=${encodeURIComponent(
                hakka.asset_id
            )}&platform=web`,
            expect.any(Object)
        );
    });

    it('rejects when the backend answers without a pair or with an error status', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(
                new Response(JSON.stringify({ slippages: {} }), {
                    headers: { 'Content-Type': 'application/json' }
                })
            )
        );
        await expect(
            fetchCrossSwapConfig('https://swap.tonkeeper.com', 'wallet-1', {})
        ).rejects.toThrow();

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })));
        await expect(
            fetchCrossSwapConfig('https://swap.tonkeeper.com', 'wallet-1', {})
        ).rejects.toThrow();
    });
});

describe('crossSwapQuoteRequestOptions', () => {
    it('leaves partner selection to the backend', () => {
        expect(crossSwapQuoteRequestOptions('eth/mainnet')).not.toHaveProperty('aggregators');
    });

    it('asks for a deposit address on every source but TON', () => {
        expect(crossSwapQuoteRequestOptions('eth/mainnet').returnDepositAddress).toBe(true);
        expect(crossSwapQuoteRequestOptions('btc/mainnet').returnDepositAddress).toBe(true);
        expect(crossSwapQuoteRequestOptions('ton/mainnet').returnDepositAddress).toBe(false);
    });
});

describe('buildCrossSwapQuoteRequest', () => {
    const asset = (assetId: string): CrossSwapAsset =>
        ({
            assetId,
            chainId: assetId.split('/').slice(0, 2).join('/'),
            supportedAggregators: []
        } as unknown as CrossSwapAsset);
    const base = {
        sourceAsset: asset('eth/mainnet/coin'),
        destinationAsset: asset('ton/mainnet/coin'),
        senderAddress: '0xsender',
        recipientAddress: 'UQrecipient',
        slippageBps: 100
    };

    it('quotes by input with the source amount', () => {
        const request = buildCrossSwapQuoteRequest({ ...base, sourceAmount: '1000' });
        expect(request?.exactType).toBe('exact_input');
        expect(request?.sourceAmount).toBe('1000');
        expect(request).not.toHaveProperty('destinationAmount');
    });

    it('quotes by output with the destination amount and no source amount', () => {
        const request = buildCrossSwapQuoteRequest({
            ...base,
            sourceAmount: '1000',
            destinationAmount: '500',
            isMax: true
        });
        expect(request?.exactType).toBe('exact_output');
        expect(request?.destinationAmount).toBe('500');
        expect(request).not.toHaveProperty('sourceAmount');
        expect(request).not.toHaveProperty('isMax');
    });

    it('sets isMax only by input', () => {
        expect(buildCrossSwapQuoteRequest({ ...base, sourceAmount: '1', isMax: true })?.isMax).toBe(
            true
        );
    });

    it('builds no request for an empty typed side', () => {
        expect(buildCrossSwapQuoteRequest({ ...base, sourceAmount: '' })).toBeUndefined();
        expect(
            buildCrossSwapQuoteRequest({ ...base, sourceAmount: '1', destinationAmount: '' })
        ).toBeUndefined();
    });
});

describe('preferredCrossSwapRoute', () => {
    const now = Date.parse('2026-09-16T12:00:00Z');
    const route = (
        routeId: string,
        aggregator: CrossSwapQuotedRoute['aggregator'],
        dateExpire = '2026-09-16T12:05:00Z'
    ): CrossSwapQuotedRoute =>
        ({
            routeId,
            aggregator,
            dateExpire,
            tags: ['recommended']
        } as unknown as CrossSwapQuotedRoute);

    it('takes the first live route in the order of the backend', () => {
        const routes = [route('a', 'omniston'), route('b', 'swapsxyz')];
        expect(preferredCrossSwapRoute({ routes }, now)?.routeId).toBe('a');
    });

    it('passes over a route whose aggregator screened the wallet', () => {
        const quote = {
            routes: [route('a', 'swapsxyz'), route('b', 'swapkit')],
            providerErrors: [
                { aggregator: 'swapsxyz' as const, code: 'wallet_screened' as const, message: '' }
            ]
        };
        expect(preferredCrossSwapRoute(quote, now)?.routeId).toBe('b');
        expect(
            preferredCrossSwapRoute({ ...quote, routes: quote.routes.slice(0, 1) }, now)
        ).toBeUndefined();
    });

    it('skips expired routes and yields nothing when all are expired', () => {
        const expired = route('a', 'swapsxyz', '2026-09-16T11:59:00Z');
        expect(
            preferredCrossSwapRoute({ routes: [expired, route('b', 'swapkit')] }, now)?.routeId
        ).toBe('b');
        expect(preferredCrossSwapRoute({ routes: [expired] }, now)).toBeUndefined();
        expect(preferredCrossSwapRoute(undefined, now)).toBeUndefined();
    });
});

describe('crossSwapQuoteRefreshDelay', () => {
    const now = Date.parse('2026-09-16T12:00:00Z');
    const quote = (lifetimeMs: number) => ({
        routes: [
            {
                routeId: 'a',
                aggregator: 'swapkit',
                dateExpire: new Date(now + lifetimeMs).toISOString()
            } as unknown as CrossSwapQuotedRoute
        ]
    });

    it('refreshes once a minute, or just before the route expires', () => {
        expect(crossSwapQuoteRefreshDelay(quote(300_000), now)).toBe(60_000);
        expect(crossSwapQuoteRefreshDelay(quote(40_000), now)).toBe(35_000);
        expect(crossSwapQuoteRefreshDelay(quote(6_000), now)).toBe(5_000);
    });

    it('asks again for a pair without a route, but not for a screened wallet', () => {
        expect(crossSwapQuoteRefreshDelay({ routes: [] }, now)).toBe(30_000);
        expect(
            crossSwapQuoteRefreshDelay(
                {
                    routes: [],
                    providerErrors: [
                        { aggregator: 'swapsxyz', code: 'wallet_screened', message: '' }
                    ]
                },
                now
            )
        ).toBe(false);
    });
});

describe('supportsExactOutput', () => {
    const asset = (supportedAggregators: string[]) =>
        ({ assetId: 'ton/mainnet/coin', supportedAggregators } as unknown as CrossSwapAsset);

    it('is true only when both assets list swapsxyz', () => {
        expect(supportsExactOutput(asset(['swapsxyz']), asset(['omniston', 'swapsxyz']))).toBe(
            true
        );
        expect(supportsExactOutput(asset(['swapsxyz']), asset(['omniston']))).toBe(false);
        expect(supportsExactOutput(asset([]), asset([]))).toBe(false);
    });
});

describe('prepareCrossSwapRoute', () => {
    const operation = {
        id: 'route-1',
        payloads: [
            {
                id: 'p1',
                type: 'main',
                chain_id: 'ton/mainnet',
                version: 1,
                amount_editable: true,
                meta: { to: 'EQdest', value: '1000', state_init: 'te6c', custom_key: 1 }
            }
        ]
    };
    const body = {
        route_id: 'route-1',
        aggregator: 'omniston',
        operation,
        human_summary: {
            action: 'swap',
            spend_asset: 'ton/mainnet/coin',
            spend_amount: '1000',
            receive_asset: 'eth/mainnet/coin'
        },
        validation_status: 'validated',
        date_expire: '2026-09-16T12:05:00Z'
    };

    it('rejects an answer with no summary or no payloads', async () => {
        for (const broken of [
            { ...body, human_summary: undefined },
            { ...body, operation: { id: 'route-1' } },
            { ...body, operation: undefined }
        ]) {
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(
                    new Response(JSON.stringify(broken), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    })
                )
            );
            await expect(
                prepareCrossSwapRoute('https://swap.tonkeeper.com', 'route-1', 'exact')
            ).rejects.toThrow('Malformed prepare response');
        }
    });

    it('posts to the v3 prepare endpoint and keeps the operation as the backend sent it', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            })
        );
        vi.stubGlobal('fetch', fetchMock);

        const prepared = await prepareCrossSwapRoute(
            'https://swap.tonkeeper.com',
            'route-1',
            'exact'
        );

        const [url, init] = fetchMock.mock.calls[0];
        expect(String(url)).toContain('/v3/crosschain/routes/route-1/prepare');
        expect(JSON.parse(String((init as RequestInit).body))).toEqual({ approval_mode: 'exact' });
        expect(prepared.routeId).toBe('route-1');
        expect(prepared.humanSummary.spendAsset).toBe('ton/mainnet/coin');
        expect(prepared.operation).toEqual(operation);
    });

    it('tells the backend when Battery pays the gas', async () => {
        const fetchMock = vi.fn().mockResolvedValue(
            new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            })
        );
        vi.stubGlobal('fetch', fetchMock);

        await prepareCrossSwapRoute(
            'https://swap.tonkeeper.com',
            'route-1',
            'exact',
            {},
            undefined,
            undefined,
            true
        );

        const [, init] = fetchMock.mock.calls[0];
        expect(JSON.parse(String((init as RequestInit).body))).toEqual({
            approval_mode: 'exact',
            battery_pays_gas: true
        });
    });
});
