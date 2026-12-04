import { expect, test } from '../../../playwright/test';
import { createPasswordSubmissionGuard } from './passwordSubmissionGuard';

test('only one pending password form submission is acquired', () => {
    const guard = createPasswordSubmissionGuard();
    const release = guard.acquire();
    expect(release).toBeDefined();
    expect(guard.acquire()).toBeUndefined();
    release!();
    expect(guard.acquire()).toBeDefined();
});

test('releasing an old attempt cannot release a newer attempt', () => {
    const guard = createPasswordSubmissionGuard();
    const first = guard.acquire()!;
    first();
    const second = guard.acquire()!;
    first();
    expect(guard.acquire()).toBeUndefined();
    second();
    expect(guard.acquire()).toBeDefined();
});

test('independent form owners have independent guards', () => {
    const first = createPasswordSubmissionGuard();
    const second = createPasswordSubmissionGuard();
    expect(first.acquire()).toBeDefined();
    expect(second.acquire()).toBeDefined();
});
