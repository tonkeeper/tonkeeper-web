/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    setMultichainAuthSession,
    _resetMultichainAuthSessionForTests
} from '../../chainkit/multichainApiAuth';
import type { DeviceAuthService } from '../../chainkit/deviceAuthService';
import { PerpsServerClock } from '../trading/perpsServerClock';
import BigNumber from 'bignumber.js';
import { context, positionState } from '../trading/perpsPlannerContext';
import { isPerpsWireDecimal } from '../perpsWireDecimal';
import { formatPerpsPrice } from '../perpsFormat';
import { PerpsMarkPricesFeed } from '../perpsMarkPrices';
import { HermesSocketHub } from '../hermesSocket';
import type { HermesListener } from '../hermesSocket';
import { getPerpsMarketDetails } from '../perpsMarkets';

describe('wire decimals', () => {
    it('accepts 64 characters and rejects 65', () => {
        expect(isPerpsWireDecimal('1'.repeat(64))).toBe(true);
        expect(isPerpsWireDecimal('1'.repeat(65))).toBe(false);
    });

    it('accepts exponent 64 and rejects 65', () => {
        expect(isPerpsWireDecimal('1e64')).toBe(true);
        expect(isPerpsWireDecimal('1e65')).toBe(false);
        expect(isPerpsWireDecimal('1e-65')).toBe(false);
    });

    it('rejects non-numeric text and formats it as empty', () => {
        expect(isPerpsWireDecimal('abc')).toBe(false);
        expect(formatPerpsPrice('1e65')).toBe('');
    });
});

describe('server clock', () => {
    it('signs on server time and refuses a clearly wrong device clock', () => {
        const clock = new PerpsServerClock();
        clock.record(new Date(1_000_000), 1_000_000 - 5_000);
        expect(clock.signingNowMs(2_000_000)).toBe(2_005_000);
        clock.record(new Date(1_000_000 + 86_400_000), 1_000_000);
        expect(() => clock.signingNowMs()).toThrow();
    });

    it('refuses to sign until the server time is known, and asks for it once', async () => {
        const fetchServerDate = vi.fn(async () => new Date(Date.now() + 5_000));
        const clock = new PerpsServerClock(fetchServerDate);
        expect(() => clock.signingNowMs()).toThrow();
        await Promise.all([clock.sync(), clock.sync()]);
        await clock.sync();
        expect(fetchServerDate).toHaveBeenCalledTimes(1);
        expect(clock.signingNowMs(1_000)).toBeGreaterThan(5_000);
    });

    it('stays unknown when the server time cannot be read', async () => {
        const clock = new PerpsServerClock(async () => {
            throw new Error('offline');
        });
        await clock.sync();
        expect(() => clock.signingNowMs()).toThrow();
    });
});

describe('position size', () => {
    const rules = { scale: { priceDecimals: 2, baseDecimals: 4, quoteDecimals: 6 } } as never;

    it('is flat only without a position or at exactly 0', () => {
        expect(positionState(undefined, rules, 1n).kind).toBe('KnownFlat');
        expect(positionState({ size: '0' } as never, rules, 1n).kind).toBe('KnownFlat');
    });

    it('is an error when the size is missing or rounds to 0', () => {
        expect(() => positionState({} as never, rules, 1n)).toThrow();
        expect(() => positionState({ size: '0.0000000000001' } as never, rules, 1n)).toThrow();
    });
});

describe('margin settings', () => {
    const rules = { scale: { priceDecimals: 2, baseDecimals: 4, quoteDecimals: 6 } } as never;
    const base = {
        scope: {} as never,
        marketId: 1n,
        rules,
        receivedAtUnixMs: 0n,
        restingOrders: [],
        ordersKnown: true
    };

    it('is unknown without a position, whatever the screen says', () => {
        const screen = { marginMode: 'isolated', leverage: 5, balance: {} } as never;
        expect(context({ ...base, screen }).marginSettings.kind).toBe('Unknown');
    });

    it('is known from an open position', () => {
        const screen = {
            balance: {},
            position: {
                size: '1',
                side: 'long',
                avgEntryPrice: '60000',
                allocatedMargin: '12000',
                leverage: 5,
                marginMode: 'cross'
            }
        } as never;
        expect(context({ ...base, screen }).marginSettings.kind).toBe('Known');
    });
});

describe('mark price feed', () => {
    const makeHub = () => {
        let listener: HermesListener | undefined;
        const hub = {
            attach: (l: HermesListener) => {
                listener = l;
                return () => undefined;
            },
            send: () => 1,
            markHealthy: () => undefined
        } as unknown as HermesSocketHub;
        return { hub, emit: () => listener! };
    };

    const priced = () => {
        const { hub, emit } = makeHub();
        const feed = new PerpsMarkPricesFeed(hub);
        const stop = feed.watch(['BTC/USD'], () => undefined);
        emit().onConnected();
        emit().onFrame({
            channel: 'subscribeMarkPrices',
            message: { name: 'subscribeMarkPricesResponse', reqid: 1 }
        } as never);
        emit().onFrame({
            channel: 'markPrices',
            message: {
                name: 'markPricesMessage',
                payload: { markPrices: [{ ticker: 'BTC/USD', markPrice: '60000' }] }
            }
        } as never);
        return { feed, emit, stop };
    };

    it('keeps a price only from the time it came', () => {
        const { feed } = priced();
        expect(feed.latest.get('BTC/USD')).toBe('60000');
        expect(feed.priceSince('BTC/USD', 0)).toBe('60000');
        expect(feed.priceSince('BTC/USD', Date.now() + 10_000)).toBeUndefined();
    });

    it('clears prices on reconnect', () => {
        const { feed, emit } = priced();
        emit().onConnected();
        expect(feed.latest.size).toBe(0);
    });

    it('clears prices on disconnect', () => {
        const { feed, emit } = priced();
        emit().onDisconnected();
        expect(feed.latest.size).toBe(0);
    });

    it('clears prices when nobody watches', () => {
        const { feed, stop } = priced();
        stop();
        expect(feed.latest.size).toBe(0);
    });
});

/** The asset details answer as the server sends it: snake_case keys and every section. */
const assetDetailsFetch = (perps: Record<string, unknown>) =>
    (async () =>
        new Response(
            JSON.stringify({
                asset: {
                    asset_type: 'perpetuals',
                    id: 'perp:1',
                    symbol: 'BTC',
                    name: 'Bitcoin',
                    decimals: 0,
                    trust_score: 100,
                    image_url: '',
                    is_scam: false,
                    verification: 'whitelist',
                    perps
                },
                sections: {
                    about: { enabled: false },
                    overview: { enabled: false },
                    trading_activity: { enabled: false },
                    links: { enabled: false }
                },
                data_freshness_sec: 0,
                info_source: { displayed_name: '', url: '' }
            }),
            { headers: { 'content-type': 'application/json' } }
        )) as unknown as typeof fetch;

describe('market details', () => {
    it('takes the ticker from the signed symbol, quoted in USD', async () => {
        const fetchImpl = assetDetailsFetch({
            symbol: 'BTC',
            base_asset: 'WBTC',
            quote_asset: 'USDT',
            market_index: 1,
            price_decimals: 2,
            size_decimals: 4
        });
        const details = await getPerpsMarketDetails({ marketId: 1, fetchImpl });
        expect(details?.ticker).toBe('BTC/USD');
    });
});

describe('server time without signing', () => {
    it('falls back to the device clock when it is skewed', () => {
        const clock = new PerpsServerClock();
        clock.record(new Date(1_000_000 + 86_400_000), 1_000_000);
        expect(clock.serverNowMs(5)).toBe(5);
    });
});

describe('bounded numbers', () => {
    it('formats an out-of-bound BigNumber as empty', () => {
        expect(formatPerpsPrice(new BigNumber('9e99999999'))).toBe('');
    });
});

describe('mark price feed after a failed subscribe', () => {
    const resubscribing = () => {
        let listener: HermesListener | undefined;
        const hub = {
            attach: (l: HermesListener) => {
                listener = l;
                return () => undefined;
            },
            send: () => 2,
            markHealthy: () => undefined
        } as unknown as HermesSocketHub;
        const feed = new PerpsMarkPricesFeed(hub);
        feed.watch(['BTC/USD'], () => undefined);
        listener!.onConnected();
        listener!.onFrame({
            channel: 'subscribeMarkPrices',
            message: { name: 'subscribeMarkPricesResponse', reqid: 2 }
        } as never);
        listener!.onFrame({
            channel: 'markPrices',
            message: {
                name: 'markPricesMessage',
                payload: { markPrices: [{ ticker: 'BTC/USD', markPrice: '60000' }] }
            }
        } as never);
        feed.watch(['ETH/USD'], () => undefined);
        return { feed, listener: listener! };
    };

    afterEach(() => {
        vi.useRealTimers();
    });

    it('clears prices on an error response', () => {
        const { feed, listener } = resubscribing();
        expect(feed.latest.size).toBe(1);
        listener.onFrame({
            channel: 'subscribeMarkPrices',
            message: { name: 'errorResponse', reqid: 2, payload: { code: 'internal' } }
        } as never);
        expect(feed.latest.size).toBe(0);
    });

    it('clears prices when the subscribe times out', () => {
        vi.useFakeTimers();
        const { feed } = resubscribing();
        expect(feed.latest.size).toBe(1);
        vi.advanceTimersByTime(29_999);
        expect(feed.latest.size).toBe(1);
        vi.advanceTimersByTime(1);
        expect(feed.latest.size).toBe(0);
    });
});

describe('Hermes token renewal', () => {
    afterEach(() => {
        vi.useRealTimers();
        _resetMultichainAuthSessionForTests();
    });

    it('waits at least 30 s before it renews a short-lived token', async () => {
        vi.useFakeTimers();
        const info = { accessToken: 'jwt', deviceId: 'd', expiresAt: Date.now() + 1_000 };
        setMultichainAuthSession({
            getSessionInfo: async () => info,
            refreshToken: async () => info.accessToken
        } as unknown as DeviceAuthService);
        const ws = {
            send: vi.fn(),
            close: vi.fn(),
            onopen: undefined as undefined | (() => void),
            onmessage: undefined as undefined | ((event: { data: string }) => void),
            onclose: undefined as undefined | (() => void),
            onerror: undefined as undefined | (() => void)
        };
        const hub = new HermesSocketHub(() => ws as unknown as WebSocket);
        const detach = hub.attach({
            onConnected: () => undefined,
            onFrame: () => undefined,
            onDisconnected: () => undefined
        });
        await vi.advanceTimersByTimeAsync(0);
        ws.onopen!();
        ws.onmessage!({
            data: JSON.stringify({
                channel: 'login',
                message: { name: 'loginResponse', reqid: 1 }
            })
        });
        await vi.advanceTimersByTimeAsync(29_999);
        expect(ws.close).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(ws.close).toHaveBeenCalledTimes(1);
        ws.onclose = undefined;
        detach();
    });
});

describe('market details with unbounded numbers', () => {
    const respond = (markPrice: string, extra: Record<string, unknown> = {}) =>
        assetDetailsFetch({
            symbol: 'BTC',
            market_index: 1,
            price_decimals: 2,
            size_decimals: 4,
            mark_price: markPrice,
            ...extra
        });

    it('takes an empty decimal as absent', async () => {
        await expect(
            getPerpsMarketDetails({
                marketId: 1,
                fetchImpl: respond('60000', { max_size_base: '' })
            })
        ).resolves.toMatchObject({ ticker: 'BTC/USD' });
    });

    it('refuses a market whose mark price is out of bounds', async () => {
        await expect(
            getPerpsMarketDetails({ marketId: 1, fetchImpl: respond('9e99999999') })
        ).resolves.toBeUndefined();
        await expect(
            getPerpsMarketDetails({ marketId: 1, fetchImpl: respond('60000') })
        ).resolves.toMatchObject({ ticker: 'BTC/USD' });
    });
});
