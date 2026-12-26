import { describe, expect, it, vi } from 'vitest';
import { KeeperBitcoinProvider } from '../provider/bitcoin';
import { createBitcoinPermissions, isBitcoinOrigin } from '../libs/service/dApp/bitcoinPermissions';

const origin = 'https://wallet.example';
const grant = { origin, address: 'test-address', accountId: 'test-account' };

describe('injected Bitcoin proof permissions', () => {
    it('accepts only the actual HTTPS top-frame origin', () => {
        expect(isBitcoinOrigin(origin, origin + '/wallet', 0)).toBe(true);
        expect(isBitcoinOrigin(origin, 'https://other.example/wallet', 0)).toBe(false);
        expect(isBitcoinOrigin(origin, origin, 1)).toBe(false);
        expect(isBitcoinOrigin(origin, origin, undefined)).toBe(false);
        expect(isBitcoinOrigin('http://wallet.example', 'http://wallet.example', 0)).toBe(false);
    });
    it('rejects an unapproved request', () => {
        expect(createBitcoinPermissions().consume({}, origin, grant.address)).toBeUndefined();
    });
    it('binds approval to port, origin and address', () => {
        const p = createBitcoinPermissions();
        const port = {};
        p.approve(port, grant);
        expect(p.consume({}, origin, grant.address)).toBeUndefined();
        expect(p.consume(port, 'https://other.example', grant.address)).toBeUndefined();
        expect(p.consume(port, origin, 'different')).toBeUndefined();
        expect(p.consume(port, origin, grant.address)).toEqual(grant);
    });
    it('allows exactly one signing request', () => {
        const p = createBitcoinPermissions();
        const port = {};
        p.approve(port, grant);
        expect(p.consume(port, origin, grant.address)).toEqual(grant);
        expect(p.consume(port, origin, grant.address)).toBeUndefined();
    });
    it('expires after five minutes', () => {
        let now = 0;
        const p = createBitcoinPermissions(() => now);
        const port = {};
        p.approve(port, grant);
        now = 300000;
        expect(p.consume(port, origin, grant.address)).toBeUndefined();
    });
    it('revokes on disconnect', () => {
        const p = createBitcoinPermissions();
        const port = {};
        p.approve(port, grant);
        p.revoke(port);
        expect(p.consume(port, origin, grant.address)).toBeUndefined();
    });
});

describe('injected Bitcoin transport', () => {
    it('exposes only the dedicated connect and BIP-322 message methods', async () => {
        const send = vi.fn(async (): Promise<unknown> => ({}));
        const provider = new KeeperBitcoinProvider({ send: send as <T>(method: string, ...params: unknown[]) => Promise<T> });
        await provider.connect();
        const payload = { address: grant.address, message: '4869', protocol: 'bip322' as const };
        await provider.signMessage(payload);
        expect(send.mock.calls).toEqual([['bitcoin_connect'], ['bitcoin_signMessage', payload]]);
        expect('sendTransaction' in provider).toBe(false);
    });
});
