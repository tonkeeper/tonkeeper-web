import { useCallback, useContext, useEffect, useRef } from 'react';

import { AnalyticsEvent } from '@tonkeeper/core/dist/analytics';

import { AddWalletContext } from '../../components/create/AddWalletContext';
import { useAccountsState } from '../../state/wallet';
import { useAppContext } from '../appContext';
import { useAnalyticsTrack } from './index';

type OnboardingEventName = Extract<AnalyticsEvent['eventName'], `onboarding_${string}`>;

/**
 * The onboarding screen events of the wallet creation flow. They go out only while the app has
 * no wallets, so adding one more wallet later reports none of them.
 */
export const useOnboardingTrack = () => {
    const { analyticsFrom } = useContext(AddWalletContext);
    const hasWallets = useAccountsState().length > 0;
    const track = useAnalyticsTrack();

    return useCallback(
        (eventName: OnboardingEventName) => {
            if (analyticsFrom !== 'onboarding' || hasWallets) return;
            void track({ eventName } as AnalyticsEvent);
        },
        [analyticsFrom, hasWallets, track]
    );
};

/** `onboarding_view_welcome`, once per showing of the start screen. */
export const useTrackWelcomeView = () => {
    const { tracker } = useAppContext();
    const hasWallets = useAccountsState().length > 0;
    const track = useAnalyticsTrack();
    const sent = useRef(false);

    useEffect(() => {
        // `track` no-ops until the tracker resolves.
        if (sent.current || !tracker || hasWallets) return;
        sent.current = true;
        void track({ eventName: 'onboarding_view_welcome' });
    }, [tracker, hasWallets, track]);
};
