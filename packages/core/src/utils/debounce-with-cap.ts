/**
 * Runs `run` once after `debounceMs` of quiet. A steady stream of calls cannot postpone the run
 * past `maxWaitMs` after the first pending call.
 */
export const createCappedDebounce = (run: () => void, debounceMs: number, maxWaitMs: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let firstPendingAt = 0;

    return {
        schedule: () => {
            const now = Date.now();
            if (timer === undefined) {
                firstPendingAt = now;
            } else {
                clearTimeout(timer);
            }

            const delay = Math.min(debounceMs, firstPendingAt + maxWaitMs - now);
            timer = setTimeout(() => {
                timer = undefined;
                run();
            }, Math.max(delay, 0));
        },
        cancel: () => {
            clearTimeout(timer);
            timer = undefined;
        }
    };
};
