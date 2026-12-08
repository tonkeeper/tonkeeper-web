import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { PerpsEntryPoint } from '@tonkeeper/core/dist/analytics/perps';

import { usePerpsAnalytics } from '../../hooks/analytics/perps';
import { useNavigate } from '../../hooks/router/useNavigate';
import { usePerpsRegionRestricted } from './usePerpsEnabled';

/**
 * Where the navigation in flight enters Perps from. It is set right before
 * the navigation and read by the section as it opens or follows the route,
 * so it never outlives that one navigation.
 */
let pendingEntry: PerpsEntryPoint | undefined;

const takePendingEntry = () => {
    const entry = pendingEntry;
    pendingEntry = undefined;
    return entry;
};

export const markPerpsEntry = (entry: PerpsEntryPoint) => {
    pendingEntry = entry;
};

/** Navigates into the Perps section from one of its in-app placements. */
export const useOpenPerps = () => {
    const navigate = useNavigate();
    return useCallback(
        (path: string, entry: PerpsEntryPoint) => {
            markPerpsEntry(entry);
            navigate(path);
        },
        [navigate]
    );
};

/**
 * Sends `perps_section_opened` once per entry into the section, once it is
 * known to be on. Moving between the section's own routes sends nothing.
 */
export const usePerpsSectionOpened = (enabled: boolean) => {
    const analytics = usePerpsAnalytics();
    const restricted = usePerpsRegionRestricted();
    const { key } = useLocation();
    const entry = useRef<PerpsEntryPoint>();
    const sent = useRef(false);

    useEffect(() => {
        const taken = takePendingEntry();
        if (entry.current === undefined) entry.current = taken ?? 'other';
        if (!enabled || sent.current) return;
        sent.current = true;
        void analytics.sectionOpened(entry.current, restricted ? 'restricted' : 'available');
    }, [key, enabled, analytics, restricted]);
};
