import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * The "checking status" state of a send whose result is not known yet, and
 * the signal that stops the checking. Unmounting stops it too.
 */
export const useBroadcastStatus = () => {
    const [checking, setChecking] = useState(false);
    const controller = useRef<AbortController>();

    const start = useCallback(() => {
        const run = new AbortController();
        controller.current = run;
        // A send that was abandoned settles later and must not touch the next one's state.
        const setOwnChecking = (value: boolean) => {
            if (controller.current === run) setChecking(value);
        };
        return {
            signal: run.signal,
            onChecking: () => setOwnChecking(true),
            finish: () => setOwnChecking(false)
        };
    }, []);
    const stopChecking = useCallback(() => controller.current?.abort(), []);
    /** Stops the checking and detaches from it, for a request that is no longer shown. */
    const abandon = useCallback(() => {
        controller.current?.abort();
        controller.current = undefined;
        setChecking(false);
    }, []);

    useEffect(() => stopChecking, [stopChecking]);

    return { checking, start, stopChecking, abandon };
};
