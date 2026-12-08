import { useEffect, useRef, useSyncExternalStore } from 'react';

/** Why the region sheet is up, as `perps_region_restricted_shown` reports it. */
export interface PerpsRegionSheetCause {
    source: 'config' | 'backend';
    flow: 'deposit' | 'trade' | 'learn_more';
}

let isOpen = false;
let cause: PerpsRegionSheetCause | undefined;
const listeners = new Set<() => void>();

const setOpen = (next: boolean) => {
    if (isOpen === next) return;
    isOpen = next;
    listeners.forEach(listener => listener());
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/**
 * Shows the region sheet. It lives outside the screen that asks for it, so a
 * deposit or trade sheet can close as it opens.
 */
export const openPerpsRegionSheet = (why: PerpsRegionSheetCause) => {
    cause = why;
    setOpen(true);
};

const closePerpsRegionSheet = () => setOpen(false);

export const usePerpsRegionSheet = () => ({
    isOpen: useSyncExternalStore(subscribe, () => isOpen),
    cause,
    close: closePerpsRegionSheet
});

/**
 * Leaves a deposit or trade sheet for the region sheet once `refused` turns
 * true: the sheet closes and the region sheet takes its place.
 */
export const useLeaveForPerpsRegionSheet = (
    refused: PerpsRegionSheetCause | undefined,
    onClose: () => void
) => {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const source = refused?.source;
    const flow = refused?.flow;
    useEffect(() => {
        if (!source || !flow) return;
        onCloseRef.current();
        openPerpsRegionSheet({ source, flow });
    }, [source, flow]);
};
