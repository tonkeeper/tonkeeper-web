import { FC, useEffect } from 'react';
import type { AnalyticsEvent } from '@tonkeeper/core/dist/analytics';
import { useAnalyticsTrack } from '@tonkeeper/uikit/dist/hooks/analytics';
import { useAppContext } from '@tonkeeper/uikit/dist/hooks/appContext';
import { useAppSdk } from '@tonkeeper/uikit/dist/hooks/appSdk';
import type { KeychainProtectionReport } from '../../electron/keychainReport';
import { KeychainDesktop } from '../../libs/keychain';

type KeychainProtectionEvent = Extract<AnalyticsEvent, { eventName: 'keychain_protection' }>;

export const toKeychainProtectionEvent = (
    report: KeychainProtectionReport
): KeychainProtectionEvent =>
    report.outcome === 'done'
        ? { eventName: 'keychain_protection', outcome: 'done' }
        : { eventName: 'keychain_protection', outcome: 'error', error_type: report.error };

/**
 * Sends the results of operations on the stored secrets to analytics. A
 * result waits in the keychain service until a tracker exists, which is only
 * after the first account.
 */
export const KeychainProtectionAnalytics: FC = () => {
    const sdk = useAppSdk();
    const { tracker } = useAppContext();
    const track = useAnalyticsTrack();

    useEffect(() => {
        const keychain = sdk.keychain;
        if (!tracker || !(keychain instanceof KeychainDesktop)) return;

        const send = () => {
            for (const report of keychain.takeProtectionReports()) {
                track(toKeychainProtectionEvent(report));
            }
        };
        send();
        return keychain.protectionReported.subscribe(send);
    }, [sdk, tracker, track]);

    return null;
};
