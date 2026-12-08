import { readFile } from 'fs/promises';
import path from 'path';
import type { Page, WebSocketRoute } from 'playwright-core';

import type { Account } from '@tonkeeper/core/dist/perpsApiGenerated/models/Account';

import {
    PERPS_IMAGE_HOST,
    perpsAccountBody,
    perpsCatalogBody,
    perpsMarketDetailsBody,
    PerpsMarketFixture
} from './perpsFixtures';

/**
 * Network stand-ins for the perps backends: the trading catalog and asset
 * details, tk-perps, and Hermes for live mark prices. Call them before
 * `mount`. Hermes needs a device session, so a test that reads mark
 * prices mounts with `hooksConfig: { deviceSession: true }`.
 */

const TEST_ASSETS_DIR = path.resolve(process.cwd(), '../../tests/playwright/test-assets');
const MARKET_IMAGES = ['duck1.jpg', 'duck2.jpg', 'duck3.jpeg'];

/** Market icons: every `PERPS_IMAGE_HOST` URL answers with one of the shared test images. */
export const mockPerpsImages = async (page: Page) => {
    await page.route(`${PERPS_IMAGE_HOST}/**`, async route => {
        const id = Number(/(\d+)\.png$/.exec(route.request().url())?.[1] ?? 0);
        const body = await readFile(
            path.join(TEST_ASSETS_DIR, MARKET_IMAGES[id % MARKET_IMAGES.length])
        );
        await route.fulfill({ body, contentType: 'image/jpeg' });
    });
};

/** What the catalog answers for one request: a page of markets, an error, or nothing yet. */
export type PerpsCatalogAnswer =
    | { markets: PerpsMarketFixture[]; nextCursor?: string }
    | 'error'
    | 'pending';

/**
 * The `tab=perpetuals` catalog. `answer` gets the request's query
 * (`q`, `filter`, `sort`, `cursor`, `page_size`), so a test can answer a
 * search or the next page differently from the first.
 */
export const mockPerpsCatalog = async (
    page: Page,
    answer: PerpsCatalogAnswer | ((query: URLSearchParams) => PerpsCatalogAnswer)
) => {
    await page.route(
        url =>
            url.pathname === '/api/v2/trading/assets' &&
            url.searchParams.get('tab') === 'perpetuals',
        async route => {
            const query = new URL(route.request().url()).searchParams;
            const result = typeof answer === 'function' ? answer(query) : answer;
            if (result === 'pending') return;
            if (result === 'error') {
                await route.fulfill({ status: 500, json: { error: 'internal' } });
                return;
            }
            await route.fulfill({ json: perpsCatalogBody(result.markets, result.nextCursor) });
        }
    );
};

/**
 * One market's details. `notFound` answers with an asset that carries no
 * Lighter market.
 */
export const mockPerpsMarketDetails = async (
    page: Page,
    answer:
        | { market: PerpsMarketFixture; about?: string }
        | { notFound: PerpsMarketFixture }
        | 'error'
        | 'pending'
) => {
    await page.route(/\/api\/v2\/trading\/assets\/[^/?]+\/details/, async route => {
        if (answer === 'pending') return;
        if (answer === 'error') {
            await route.fulfill({ status: 500, json: { error: 'internal' } });
            return;
        }
        const body =
            'notFound' in answer
                ? perpsMarketDetailsBody(answer.notFound, { perps: false })
                : perpsMarketDetailsBody(answer.market, { about: answer.about });
        await route.fulfill({ json: body });
    });
};

/** `GET /account` on tk-perps. `pending` keeps the screens in their resolving look. */
export const mockPerpsAccount = async (page: Page, answer: Account | 'pending') => {
    await page.route(/\/tk-perps\/public-api\/v1\/account(\?|$)/, async route => {
        if (answer === 'pending') return;
        await route.fulfill({ json: perpsAccountBody(answer) });
    });
};

type HermesMessage = { channel?: string; message?: { reqid?: number; payload?: unknown } };

const hermesFrame = (channel: string, name: string, reqid?: number, payload?: object) =>
    JSON.stringify({ channel, message: { name, reqid, ...(payload && { payload }) } });

/**
 * Hermes: accepts the login and every mark-price subscription, then sends
 * the subscribed tickers' prices from `prices` at once. `push` sends later
 * ticks to every open socket.
 */
export const mockHermes = async (page: Page, prices: Record<string, string> = {}) => {
    const current = { ...prices };
    const sockets = new Map<WebSocketRoute, string[]>();

    const sendPrices = (ws: WebSocketRoute, tickers: string[]) => {
        const markPrices = tickers
            .filter(ticker => current[ticker] !== undefined)
            .map(ticker => ({ ticker, markPrice: current[ticker] }));
        if (markPrices.length > 0) {
            ws.send(hermesFrame('markPrices', 'markPricesMessage', undefined, { markPrices }));
        }
    };

    await page.routeWebSocket(/\/hermes\/public-api\/v1\/ws/, ws => {
        sockets.set(ws, []);
        ws.onClose(() => sockets.delete(ws));
        ws.onMessage(raw => {
            const { channel, message }: HermesMessage = JSON.parse(String(raw));
            if (channel === 'login') {
                ws.send(hermesFrame('login', 'loginResponse', message?.reqid));
            } else if (channel === 'subscribeMarkPrices') {
                const tickers = (message?.payload as { tickers?: string[] })?.tickers ?? [];
                sockets.set(ws, tickers);
                ws.send(
                    hermesFrame(
                        'subscribeMarkPrices',
                        'subscribeMarkPricesResponse',
                        message?.reqid
                    )
                );
                sendPrices(ws, tickers);
            }
        });
    });

    return {
        push(next: Record<string, string>) {
            Object.assign(current, next);
            sockets.forEach((tickers, ws) => sendPrices(ws, tickers));
        }
    };
};

/** 25 Jan 2026, 14:00 UTC: the first bar of every mocked candle feed. */
export const PERPS_CANDLES_START_MS = 1769349600000;

/** `[open, high, low, close, base volume]` per bar, oldest first. */
export type PerpsCandlesAnswer =
    | [number, number, number, number, number][]
    | 'unavailable'
    | 'failed';

/** Answers kandelabr's candle batch with the same bars for whatever market and resolution is asked. */
export const mockPerpsCandles = async (page: Page, answer: PerpsCandlesAnswer) => {
    await page.route(/\/kandelabr\/public-api\/v1\/candles\/batch/, async route => {
        if (answer === 'unavailable' || answer === 'failed') {
            await route.fulfill({ status: answer === 'failed' ? 500 : 400, json: {} });
            return;
        }
        const { requests } = route.request().postDataJSON() as {
            requests: { ticker: string; resolution: string }[];
        };
        await route.fulfill({
            json: {
                responses: requests.map(({ ticker, resolution }, index) => ({
                    ticker,
                    resolution,
                    start_ts: PERPS_CANDLES_START_MS,
                    candles: answer.map(([o, h, l, c, v]) =>
                        index === 0
                            ? { o: String(o), h: String(h), l: String(l), c: String(c) }
                            : { v: String(v) }
                    )
                }))
            }
        });
    });
};
