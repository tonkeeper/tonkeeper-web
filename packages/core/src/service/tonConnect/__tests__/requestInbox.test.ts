/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TonConnectAppRequestPayload } from '../../../entries/tonConnect';
import { TonConnectRequestInbox } from '../requestInbox';

const NOW = 1_800_000_000;

const transaction = (id: string, validUntil = NOW + 300) =>
    ({
        id,
        kind: 'sendTransaction',
        payload: { valid_until: validUntil, messages: [] }
    } as unknown as TonConnectAppRequestPayload);

const signData = (id: string) =>
    ({
        id,
        kind: 'signData',
        payload: { type: 'text', text: 'hello' }
    } as unknown as TonConnectAppRequestPayload);

describe('TonConnectRequestInbox', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(NOW * 1000);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('passes a request to the current listener', () => {
        const inbox = new TonConnectRequestInbox();
        const listener = vi.fn();
        inbox.subscribe(listener);
        inbox.push(transaction('1'));

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps a request that arrives with no listener for the next one', () => {
        const inbox = new TonConnectRequestInbox();
        const request = transaction('1');
        inbox.push(request);
        const listener = vi.fn();
        inbox.subscribe(listener);

        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(request);
    });

    it('delivers a waiting request once', () => {
        const inbox = new TonConnectRequestInbox();
        inbox.push(transaction('1'));
        inbox.subscribe(vi.fn())();
        const next = vi.fn();
        inbox.subscribe(next);

        expect(next).not.toHaveBeenCalled();
    });

    it('does not repeat a request that a listener got before it unsubscribed', () => {
        const inbox = new TonConnectRequestInbox();
        const unsubscribe = inbox.subscribe(vi.fn());
        inbox.push(transaction('1'));
        unsubscribe();
        const next = vi.fn();
        inbox.subscribe(next);

        expect(next).not.toHaveBeenCalled();
    });

    it('keeps a request that arrives after the last listener left', () => {
        const inbox = new TonConnectRequestInbox();
        inbox.subscribe(vi.fn())();
        const request = signData('1');
        inbox.push(request);
        const next = vi.fn();
        inbox.subscribe(next);

        expect(next).toHaveBeenCalledWith(request);
    });

    it('keeps only the newest waiting request', () => {
        const inbox = new TonConnectRequestInbox();
        const newest = transaction('2');
        inbox.push(transaction('1'));
        inbox.push(newest);
        const listener = vi.fn();
        inbox.subscribe(listener);

        expect(listener.mock.calls).toEqual([[newest]]);
    });

    it('drops a waiting transaction that has expired', () => {
        const inbox = new TonConnectRequestInbox();
        inbox.push(transaction('1', NOW + 60));
        vi.setSystemTime((NOW + 60) * 1000);
        const listener = vi.fn();
        inbox.subscribe(listener);

        expect(listener).not.toHaveBeenCalled();
    });
});
