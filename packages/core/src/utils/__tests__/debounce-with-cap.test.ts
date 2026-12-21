/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCappedDebounce } from '../debounce-with-cap';

describe('createCappedDebounce', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('runs once for calls inside the debounce gap', () => {
        const run = vi.fn();
        const d = createCappedDebounce(run, 1000, 5000);
        d.schedule();
        vi.advanceTimersByTime(400);
        d.schedule();
        vi.advanceTimersByTime(400);
        d.schedule();
        vi.advanceTimersByTime(999);
        expect(run).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(run).toHaveBeenCalledTimes(1);
    });

    it('runs at the cap when calls never pause', () => {
        const run = vi.fn();
        const d = createCappedDebounce(run, 1000, 5000);
        for (let i = 0; i < 20; i++) {
            d.schedule();
            vi.advanceTimersByTime(500);
        }
        expect(run).toHaveBeenCalledTimes(2);
    });

    it('measures the cap from the first pending call', () => {
        const run = vi.fn();
        const d = createCappedDebounce(run, 1000, 5000);
        d.schedule();
        for (let i = 0; i < 9; i++) {
            vi.advanceTimersByTime(500);
            d.schedule();
        }
        vi.advanceTimersByTime(499);
        expect(run).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(run).toHaveBeenCalledTimes(1);
    });

    it('does not run after cancel', () => {
        const run = vi.fn();
        const d = createCappedDebounce(run, 1000, 5000);
        d.schedule();
        d.cancel();
        vi.advanceTimersByTime(10000);
        expect(run).not.toHaveBeenCalled();
    });
});
