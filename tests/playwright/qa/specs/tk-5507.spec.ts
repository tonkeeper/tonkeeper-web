import type { Page, TestInfo } from '@playwright/test';
import { appears, expect, test } from '../fixtures';

/**
 * TK-5507: the manifest URL sent to c.tonapi.io/json is base64 with `+` -> `-` and `/` -> `_`.
 * Every case opens a real TonConnect link (/ton-connect?v=2&id=&r=) and reads the real proxy request.
 * Only C6 mocks the proxy (404). No case signs or spends: connect approval in C10 is free.
 */

const BASE_MANIFEST = 'https://ton-connect.github.io/demo-dapp-with-wallet/tonconnect-manifest.json';
const DAPP_NAME = /Demo Dapp with wallet/i;
const ICON = 'https://ton-connect.github.io/demo-dapp-with-wallet/apple-touch-icon.png';

// The static host ignores the query, so every variant serves the same manifest while btoa() differs.
const URL_PLAIN = `${BASE_MANIFEST}?q=104~&`; // no + and no /
const URL_PLUS = `${BASE_MANIFEST}?q=0>&`; // contains +
const URL_SLASH = `${BASE_MANIFEST}?q=100>?`; // contains /
const URL_BOTH = `${BASE_MANIFEST}?q=>>>>?>`; // contains + and / and padding
const URL_PAD0 = `${BASE_MANIFEST}?q=>>`; // btoa has no padding
const URL_PAD1 = `${BASE_MANIFEST}?q=>`; // one =
const URL_PAD2 = `${BASE_MANIFEST}?q=>>>`; // two =
const URL_LONG = `${BASE_MANIFEST}?a=1&b=~x&c=${'d>?'.repeat(40)}&e=~f`;

const proxyParam = (requestUrl: string) => requestUrl.split('url=')[1].split('&')[0];

const decodeProxyParam = (param: string) =>
    Buffer.from(param.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

const connectLink = (manifestUrl: string) => {
    const r = encodeURIComponent(
        JSON.stringify({ manifestUrl, items: [{ name: 'ton_addr' }] })
    );
    return `/ton-connect?v=2&id=${'ab'.repeat(32)}&r=${r}`;
};

const watchProxy = (page: Page) => {
    const requests: string[] = [];
    const statuses: number[] = [];
    const pageErrors: string[] = [];
    page.on('request', r => {
        const u = new URL(r.url());
        if (u.host === 'c.tonapi.io' && u.pathname === '/json') requests.push(r.url());
    });
    page.on('response', r => {
        const u = new URL(r.url());
        if (u.host === 'c.tonapi.io' && u.pathname === '/json') statuses.push(r.status());
    });
    page.on('pageerror', e => pageErrors.push(e.message));
    return { requests, statuses, pageErrors };
};

const closePromo = async (page: Page) => {
    const later = page.getByRole('button', { name: 'Later' });
    if (await appears(later, 4_000)) await later.click();
};

const open = async (page: Page, manifestUrl: string) => {
    const watch = watchProxy(page);
    await closePromo(page);
    await page.goto(connectLink(manifestUrl));
    return watch;
};

const expectConnectScreen = async (page: Page) => {
    await expect(page.getByText(DAPP_NAME).first()).toBeVisible({ timeout: 30_000 });
};

const shot = async (page: Page, testInfo: TestInfo, name: string) =>
    testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });

const expectSafeParam = (requests: string[]) => {
    expect(requests.length).toBeGreaterThan(0);
    for (const url of requests) {
        const param = proxyParam(url);
        expect(param, url).not.toContain('+');
        expect(param, url).not.toContain('%20');
        expect(param, url).not.toContain('/');
        expect(param, url).toMatch(/^[A-Za-z0-9_-]+={0,2}$/);
    }
};

test('TK-5507 C1 plain manifest still connects on wallet A', async ({ walletA }, testInfo) => {
    const { requests, statuses } = await open(walletA, URL_PLAIN);
    await expectConnectScreen(walletA);
    await expect(walletA.locator(`img[src="${ICON}"]`).first()).toBeVisible();
    expect(statuses).toContain(200);
    expect(decodeProxyParam(proxyParam(requests[0]))).toBe(URL_PLAIN);
    await shot(walletA, testInfo, 'c1-connect-screen');
});

test('TK-5507 C2 one proxy request answers 200 on wallet B', async ({ walletB }, testInfo) => {
    const { requests, statuses } = await open(walletB, URL_PLAIN);
    await expectConnectScreen(walletB);
    await walletB.waitForTimeout(3_000);
    expect(requests).toHaveLength(1);
    expect(statuses).toEqual([200]);
    await shot(walletB, testInfo, 'c2-connect-screen');
});

for (const [id, title, manifestUrl, char] of [
    ['C3', 'plus', URL_PLUS, '+'],
    ['C4', 'slash', URL_SLASH, '/']
] as const) {
    test(`TK-5507 ${id} manifest with ${title} in base64 loads on A and B`, async ({
        walletA,
        walletB
    }, testInfo) => {
        expect(btoa(manifestUrl)).toContain(char);
        for (const [label, page] of [
            ['A', walletA],
            ['B', walletB]
        ] as const) {
            const { requests, statuses } = await open(page, manifestUrl);
            await expectConnectScreen(page);
            expectSafeParam(requests);
            expect(statuses).toContain(200);
            expect(decodeProxyParam(proxyParam(requests[0]))).toBe(manifestUrl);
            await shot(page, testInfo, `${id.toLowerCase()}-wallet-${label}`);
        }
    });
}

test('TK-5507 C5 manifest with + and / keeps its padding on wallet A', async ({ walletA }) => {
    expect(btoa(URL_BOTH)).toMatch(/\+/);
    expect(btoa(URL_BOTH)).toMatch(/\//);
    const { requests, statuses } = await open(walletA, URL_BOTH);
    await expectConnectScreen(walletA);
    expectSafeParam(requests);
    expect(proxyParam(requests[0])).toMatch(/={1,2}$/);
    expect(statuses).toContain(200);
});

test('TK-5507 C6 proxy 404 shows no connect screen and no page error', async ({
    walletA
}, testInfo) => {
    const watch = watchProxy(walletA);
    await walletA.route(/c\.tonapi\.io\/json/, route =>
        route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
    );
    await closePromo(walletA);
    await walletA.goto(connectLink(URL_BOTH));
    await expect.poll(() => watch.requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await walletA.waitForTimeout(3_000);
    expectSafeParam(watch.requests);
    await expect(walletA.getByText(DAPP_NAME)).toHaveCount(0);
    expect(watch.pageErrors).toEqual([]);
    await shot(walletA, testInfo, 'c6-after-404');
});

test('TK-5507 C7 no proxy request holds + or %20 for several + manifests on wallet B', async ({
    walletB
}) => {
    const urls = [URL_PLUS, `${BASE_MANIFEST}?q=1>&`, `${BASE_MANIFEST}?q=>>>>`, URL_BOTH];
    const seen: string[] = [];
    for (const manifestUrl of urls) {
        expect(btoa(manifestUrl)).toContain('+');
        const { requests } = await open(walletB, manifestUrl);
        await expectConnectScreen(walletB);
        seen.push(...requests);
    }
    expect(seen.length).toBeGreaterThanOrEqual(urls.length);
    expectSafeParam(seen);
});

test('TK-5507 C8 padding count matches btoa() for 0, 1 and 2 characters on wallet A', async ({
    walletA
}) => {
    for (const [manifestUrl, pad] of [
        [URL_PAD0, 0],
        [URL_PAD1, 1],
        [URL_PAD2, 2]
    ] as const) {
        const expected = btoa(manifestUrl).match(/=*$/)![0].length;
        expect(expected).toBe(pad);
        const { requests, statuses } = await open(walletA, manifestUrl);
        await expectConnectScreen(walletA);
        expectSafeParam(requests);
        expect(proxyParam(requests[0]).match(/=*$/)![0].length).toBe(pad);
        expect(statuses).toContain(200);
    }
});

test('TK-5507 C9 long manifest URL round-trips through the proxy parameter on wallet B', async ({
    walletB
}) => {
    expect(URL_LONG.length).toBeGreaterThan(200);
    const { requests, statuses } = await open(walletB, URL_LONG);
    await expectConnectScreen(walletB);
    expectSafeParam(requests);
    expect(decodeProxyParam(proxyParam(requests[0]))).toBe(URL_LONG);
    expect(statuses).toContain(200);
});

test('TK-5507 C10 connected dApp with a + manifest survives a reload on wallet A', async ({
    walletA
}, testInfo) => {
    await open(walletA, URL_PLUS);
    await expectConnectScreen(walletA);
    await walletA.getByRole('button', { name: 'Connect Wallet' }).click();
    await expect(walletA.getByRole('button', { name: 'Connect Wallet' })).toHaveCount(0, {
        timeout: 30_000
    });
    await walletA.reload();
    await closePromo(walletA);
    await walletA.getByText('Settings', { exact: true }).click();
    await walletA.getByText('Connected Apps', { exact: true }).first().click();
    await expect(walletA.getByText(DAPP_NAME).first()).toBeVisible({ timeout: 30_000 });
    await expect(walletA.locator(`img[src="${ICON}"]`).first()).toBeVisible();
    await shot(walletA, testInfo, 'c10-connected-apps');
});
