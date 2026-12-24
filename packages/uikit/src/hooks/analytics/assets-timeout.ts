import { useEffect, useRef } from 'react';
import { MULTICHAIN_WALLET_REQUEST_TIMEOUT_MS } from '@tonkeeper/core/dist/service/multichainWalletService';
import { TimeoutError } from '@tonkeeper/core/dist/utils/common';
import { useAppContext } from '../appContext';
import { useAnalyticsTrack } from './index';

export const WALLET_ASSETS_TIMEOUT_ERROR_CODE = 'wallet_assets_timeout';

/**
 * Reports a timed-out assets load once per screen visit: background polling
 * keeps failing while the connection is stalled, and each failure would
 * otherwise count again.
 *
 * `shownError` is the error behind the retry state on screen, `undefined`
 * while that state is not shown.
 */
export const useTrackAssetsTimeout = (
    screen: 'home' | 'send',
    isScreenOpen: boolean,
    shownError: Error | null | undefined
) => {
    const { tracker } = useAppContext();
    const track = useAnalyticsTrack();
    const tracked = useRef(false);
    const isTimeout = shownError instanceof TimeoutError;

    useEffect(() => {
        if (!isScreenOpen) {
            tracked.current = false;
            return;
        }
        if (!tracker || !isTimeout || tracked.current) return;
        tracked.current = true;
        track({
            eventName: 'custom_error',
            severity: 'error',
            error_message: 'Wallet assets request timed out',
            error_code: WALLET_ASSETS_TIMEOUT_ERROR_CODE,
            other_metadata: JSON.stringify({
                screen,
                timeout_ms: MULTICHAIN_WALLET_REQUEST_TIMEOUT_MS
            })
        });
    }, [tracker, track, screen, isScreenOpen, isTimeout]);
};
