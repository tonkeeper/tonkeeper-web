import type { Page, TestInfo } from '@playwright/test';
import { appears, expect, test } from '../fixtures';

/**
 * TK-5536: a WalletConnect session request that WalletKit emits again must not open a second sheet.
 * A real dApp (the WalletConnect sign client, loaded in a second tab of the same context) pairs with
 * wallet A and sends personal_sign requests. Nothing is signed: every sheet is closed (rejected).
 */

const PROJECT_ID = '40fc7f4df9303c75ce9779cd9f9c48d1';
const SIGN_CLIENT = 'https://esm.sh/@walletconnect/sign-client@2.21.0';

const MSG_1 = 'TK5536 first request';
const MSG_2 = 'TK5536 second request';

type ReqState = { status: 'pending' | 'ok' | 'rejected'; message?: string };

const shot = async (page: Page, testInfo: TestInfo, name: string) =>
    testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });

const confirmSheets = (wallet: Page) =>
    wallet
        .getByRole('dialog')
        .filter({ has: wallet.getByRole('button', { name: 'Confirm', exact: true }) });

async function closePromo(wallet: Page) {
    const later = wallet.getByRole('button', { name: 'Later' });
    if (await appears(later, 4_000)) await later.click();
}

/** Opens the dApp tab, pairs it with the wallet and returns helpers to drive it. */
async function pairDapp(wallet: Page, testInfo: TestInfo) {
    const log: string[] = [];
    wallet.on(
        'console',
        m => m.type() === 'error' && log.push(`wallet console: ${m.text().slice(0, 300)}`)
    );
    wallet.on('pageerror', e => log.push(`wallet pageerror: ${e.message.slice(0, 300)}`));
    try {
        return await pairDappInner(wallet);
    } catch (e) {
        await testInfo.attach('pair-log', {
            body: log.join('\n') || 'empty',
            contentType: 'text/plain'
        });
        await shot(wallet, testInfo, 'pair-failed');
        throw e;
    }
}

async function pairDappInner(wallet: Page) {
    const dapp = await wallet.context().newPage();
    // Static files carry no CSP; index.html does, and it would block the esm.sh import.
    await dapp.goto('/robots.txt');
    const origin = new URL(dapp.url()).origin;

    await dapp.evaluate(
        async ({ projectId, origin, sdk }) => {
            const { default: SignClient } = await import(/* @vite-ignore */ sdk);
            const client = await SignClient.init({
                projectId,
                metadata: {
                    name: 'TK-5536 QA dApp',
                    description: 'QA harness',
                    url: origin,
                    icons: []
                }
            });
            const w = window as any;
            w.__client = client;
            w.__reqs = {};
            const { uri, approval } = await client.connect({
                optionalNamespaces: {
                    eip155: {
                        chains: ['eip155:1'],
                        methods: ['personal_sign'],
                        events: []
                    }
                }
            });
            w.__uri = uri;
            w.__session = approval().then((s: any) => {
                w.__sessionDone = s;
                return s;
            });
        },
        { projectId: PROJECT_ID, origin, sdk: SIGN_CLIENT }
    );
    const uri: string = await dapp.evaluate(() => (window as any).__uri);
    expect(uri).toMatch(/^wc:/);

    await wallet.goto('/multichain/browser?tab=connected');
    await closePromo(wallet);
    await wallet.getByRole('button', { name: 'Connect dApp' }).first().click();
    await wallet.locator('#connect-link').fill(uri);
    await wallet.getByRole('button', { name: 'Connect Wallet' }).click();

    // The proposal sheet: approve it. A dApp the wallet cannot verify adds a risk warning.
    // The paste sheet stays mounted under the proposal sheet with its own disabled submit button.
    const approve = wallet
        .getByRole('button', { name: 'Connect Wallet' })
        .and(wallet.locator(':not([form="connect-paste-form"])'));
    await expect(approve).toBeVisible({ timeout: 45_000 });
    await expect(approve).toBeEnabled({ timeout: 45_000 });
    await approve.click();
    const anyway = wallet.getByRole('button', { name: 'Connect anyway' });
    if (await appears(anyway, 4_000)) await anyway.click();

    await dapp.waitForFunction(() => Boolean((window as any).__sessionDone), null, {
        timeout: 60_000
    });
    const address: string = await dapp.evaluate(
        () => (window as any).__sessionDone.namespaces.eip155.accounts[0].split(':')[2]
    );
    // Back to a clean wallet screen; the session stays.
    await appears(wallet.getByRole('button', { name: 'Connect Wallet' }), 1_000);

    const send = (tag: string, text: string) =>
        dapp.evaluate(
            ({ tag, text, address }) => {
                const w = window as any;
                const hex =
                    '0x' +
                    Array.from(new TextEncoder().encode(text))
                        .map(b => b.toString(16).padStart(2, '0'))
                        .join('');
                w.__reqs[tag] = { status: 'pending' };
                w.__client
                    .request({
                        topic: w.__sessionDone.topic,
                        chainId: 'eip155:1',
                        request: { method: 'personal_sign', params: [hex, address] }
                    })
                    .then(
                        () => (w.__reqs[tag] = { status: 'ok' }),
                        (e: any) =>
                            (w.__reqs[tag] = {
                                status: 'rejected',
                                message: String(e?.message ?? e)
                            })
                    );
            },
            { tag, text, address }
        );

    const state = (tag: string): Promise<ReqState | undefined> =>
        dapp.evaluate(tag => (window as any).__reqs[tag], tag);

    const disconnect = () =>
        dapp.evaluate(() => {
            const w = window as any;
            return w.__client.disconnect({
                topic: w.__sessionDone.topic,
                reason: { code: 6000, message: 'QA disconnect' }
            });
        });

    return { dapp, send, state, disconnect };
}

const closeSheet = async (wallet: Page) => {
    const sheet = confirmSheets(wallet).first();
    await sheet.getByRole('button', { name: 'Close' }).click();
};

test('TK-5536 C1 one request opens one confirm sheet', async ({ walletA }, testInfo) => {
    const { send, disconnect } = await pairDapp(walletA, testInfo);
    await send('r1', MSG_1);
    const sheet = confirmSheets(walletA);
    await expect(sheet).toHaveCount(1, { timeout: 45_000 });
    await expect(sheet.getByText(MSG_1)).toBeVisible();
    await walletA.waitForTimeout(3_000);
    await expect(sheet).toHaveCount(1);
    await shot(walletA, testInfo, 'C1-one-sheet');
    await closeSheet(walletA);
    await disconnect().catch(() => undefined);
});

test('TK-5536 C2 a second request opens no second sheet', async ({ walletA }, testInfo) => {
    const { send, disconnect } = await pairDapp(walletA, testInfo);
    await send('r1', MSG_1);
    const sheet = confirmSheets(walletA);
    await expect(sheet).toHaveCount(1, { timeout: 45_000 });
    await send('r2', MSG_2);
    await walletA.waitForTimeout(8_000);
    await expect(sheet).toHaveCount(1);
    await expect(sheet.getByText(MSG_1)).toBeVisible();
    await expect(sheet.getByText(MSG_2)).toHaveCount(0);
    await shot(walletA, testInfo, 'C2-still-first');
    await closeSheet(walletA);
    await disconnect().catch(() => undefined);
});

test('TK-5536 C3 distinct requests open one after another', async ({ walletA }, testInfo) => {
    const { send, state, disconnect } = await pairDapp(walletA, testInfo);
    await send('r1', MSG_1);
    const sheet = confirmSheets(walletA);
    await expect(sheet).toHaveCount(1, { timeout: 45_000 });
    await send('r2', MSG_2);
    await walletA.waitForTimeout(4_000);
    await closeSheet(walletA);
    await expect(sheet.getByText(MSG_2)).toBeVisible({ timeout: 30_000 });
    await expect(sheet).toHaveCount(1);
    await expect
        .poll(async () => (await state('r1'))?.status, { timeout: 30_000 })
        .toBe('rejected');
    expect((await state('r2'))?.status).toBe('pending');
    await shot(walletA, testInfo, 'C3-second-sheet');
    await closeSheet(walletA);
    await disconnect().catch(() => undefined);
});

test('TK-5536 C4 no sheet opens after all requests are answered', async ({ walletA }, testInfo) => {
    const { send, state, disconnect } = await pairDapp(walletA, testInfo);
    await send('r1', MSG_1);
    const sheet = confirmSheets(walletA);
    await expect(sheet).toHaveCount(1, { timeout: 45_000 });
    await send('r2', MSG_2);
    await walletA.waitForTimeout(4_000);
    await closeSheet(walletA);
    await expect(sheet.getByText(MSG_2)).toBeVisible({ timeout: 30_000 });
    await closeSheet(walletA);
    await expect(sheet).toHaveCount(0, { timeout: 15_000 });
    await walletA.waitForTimeout(10_000);
    await expect(sheet).toHaveCount(0);
    await expect
        .poll(async () => (await state('r1'))?.status, { timeout: 30_000 })
        .toBe('rejected');
    await expect
        .poll(async () => (await state('r2'))?.status, { timeout: 30_000 })
        .toBe('rejected');
    await shot(walletA, testInfo, 'C4-no-sheet');
    await disconnect().catch(() => undefined);
});

test('TK-5536 C5 a dApp disconnect drops its queued requests', async ({ walletA }, testInfo) => {
    const { send, disconnect } = await pairDapp(walletA, testInfo);
    await send('r1', MSG_1);
    const sheet = confirmSheets(walletA);
    await expect(sheet).toHaveCount(1, { timeout: 45_000 });
    await send('r2', MSG_2);
    await walletA.waitForTimeout(4_000);
    await disconnect();
    await expect(sheet).toHaveCount(0, { timeout: 45_000 });
    await walletA.waitForTimeout(10_000);
    await expect(sheet).toHaveCount(0);
    await shot(walletA, testInfo, 'C5-after-disconnect');
});

test('TK-5536 C6 legacy TON wallet home still works', async ({ walletB }, testInfo) => {
    const errors: string[] = [];
    walletB.on('pageerror', e => errors.push(e.message));
    await closePromo(walletB);
    await walletB.goto('/');
    await closePromo(walletB);
    await expect(walletB.getByRole('button', { name: 'Send', exact: true }).first()).toBeVisible({
        timeout: 45_000
    });
    await expect(walletB.getByText('Error Occurred')).toHaveCount(0);
    await expect(walletB.getByText(/[$€₽£]\s?\d|\d[\d.,\s]*\s?[$€₽£]/).first()).toBeVisible({
        timeout: 45_000
    });
    await shot(walletB, testInfo, 'C6-home');
    expect(errors).toEqual([]);
});
