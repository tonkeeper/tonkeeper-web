/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TonTransport } from '@ton-community/ton-ledger';
import { waitTonAppReady } from '../waitTonAppReady';

const never = () => new Promise<never>(() => {});

const makeTransport = (isAppOpen: () => Promise<boolean>, getAddress: () => Promise<unknown>) =>
    ({ isAppOpen, getAddress, transport: {} } as unknown as TonTransport);

describe('waitTonAppReady', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('pairs when getAddress is slower than the isAppOpen limit', async () => {
        const t = makeTransport(
            () => new Promise(r => setTimeout(() => r(true), 250)),
            () => new Promise(r => setTimeout(() => r({}), 1500))
        );
        const reconnect = vi.fn();
        const p = waitTonAppReady(t, reconnect);
        await vi.advanceTimersByTimeAsync(2000);
        expect(await p).toBe(t);
        expect(reconnect).not.toHaveBeenCalled();
    });

    it('returns null within 1.5 s and does not reconnect when the TON app is not open', async () => {
        const t = makeTransport(
            () => Promise.resolve(false),
            () => Promise.resolve({})
        );
        const reconnect = vi.fn();
        const p = waitTonAppReady(t, reconnect);
        await vi.advanceTimersByTimeAsync(1500);
        expect(await p).toBeNull();
        expect(reconnect).not.toHaveBeenCalled();
    });

    it('returns null within 1.5 s when the device is locked', async () => {
        const t = makeTransport(
            () => Promise.resolve(true),
            () => Promise.reject(new Error('0x530c'))
        );
        const p = waitTonAppReady(t, vi.fn());
        await vi.advanceTimersByTimeAsync(1500);
        expect(await p).toBeNull();
    });

    it('stops without reconnect after the signal aborts', async () => {
        const hung = makeTransport(never, never);
        const reconnect = vi.fn().mockResolvedValue(hung);
        const controller = new AbortController();
        const p = waitTonAppReady(hung, reconnect, controller.signal);
        await vi.advanceTimersByTimeAsync(100);
        controller.abort();
        await vi.advanceTimersByTimeAsync(1000);
        expect(await p).toBeNull();
        expect(reconnect).not.toHaveBeenCalled();
    });

    it('reconnects after a hung request and pairs on the new transport', async () => {
        const hung = makeTransport(never, never);
        const fresh = makeTransport(
            () => Promise.resolve(true),
            () => Promise.resolve({})
        );
        const reconnect = vi.fn().mockResolvedValue(fresh);
        const p = waitTonAppReady(hung, reconnect);
        await vi.advanceTimersByTimeAsync(1000);
        expect(await p).toBe(fresh);
        expect(reconnect).toHaveBeenCalledWith(hung);
    });

    it('returns null within 15 s when no request is ever answered', async () => {
        const hung = makeTransport(never, never);
        const p = waitTonAppReady(hung, async () => hung);
        await vi.advanceTimersByTimeAsync(15000);
        expect(await p).toBeNull();
    });

    it('returns null within 15 s when reconnect never settles', async () => {
        const hung = makeTransport(never, never);
        const p = waitTonAppReady(hung, never);
        await vi.advanceTimersByTimeAsync(15000);
        expect(await p).toBeNull();
    });
});
