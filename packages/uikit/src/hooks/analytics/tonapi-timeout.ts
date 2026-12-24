import { useEffect } from 'react';
import { TONAPI_READ_TIMEOUT_MS, tonApiReadTimeouts } from '@tonkeeper/core/dist/entries/network';
import { useAppContext } from '../appContext';
import { useAnalyticsTrack } from './index';

let reported = false;

/** Resource name only: the rest of the path carries wallet addresses. */
const toResource = (url: string) => /\/v2\/([a-z_-]+)/.exec(url)?.[1];

/**
 * Reports that tonapi reads time out, once per app session: a stalled
 * connection fails every query the app polls.
 */
export const useTrackTonApiTimeout = () => {
    const { tracker } = useAppContext();
    const track = useAnalyticsTrack();

    useEffect(() => {
        if (!tracker) return;
        return tonApiReadTimeouts.subscribe(url => {
            if (reported) return;
            reported = true;
            track({
                eventName: 'custom_error',
                severity: 'error',
                error_message: 'Tonapi request timed out',
                error_code: 'tonapi_timeout',
                other_metadata: JSON.stringify({
                    resource: toResource(url),
                    timeout_ms: TONAPI_READ_TIMEOUT_MS
                })
            });
        });
    }, [tracker, track]);
};
