import { FC } from 'react';

import { useAppSdk } from '../../../../hooks/appSdk';
import { useNavigate } from '../../../../hooks/router/useNavigate';
import { useTranslation } from '../../../../hooks/translation';
import { MultichainRoute } from '../../../../libs/routes';
import { Switch } from '../../../../primitives/Switch';
import {
    useSetWalletNotificationsEnabled,
    useWalletNotificationsEnabled
} from '../../../../state/walletNotifications';
import { SettingsListCell, SettingsListGroup } from './SettingsList';
import { SettingsPageLayout } from './SettingsPageLayout';

export const WalletNotificationsSettingsView: FC<{
    compact?: boolean;
    enabled: boolean;
    disabled?: boolean;
    /** Where to look when notifications arrive but the system does not show them. */
    hint?: string;
    onToggle: (checked: boolean) => void;
    onBack: () => void;
}> = ({ compact = false, enabled, disabled, hint, onToggle, onBack }) => {
    const { t } = useTranslation();

    return (
        <SettingsPageLayout compact={compact} title={t('settings_notifications')} onBack={onBack}>
            <div className="px-4 pb-4">
                <SettingsListGroup>
                    <SettingsListCell
                        title={t('push_settings_trading')}
                        subtitle={t('push_settings_trading_subtitle')}
                        rightNode={
                            <Switch checked={enabled} onChange={onToggle} disabled={disabled} />
                        }
                    />
                </SettingsListGroup>
                {hint && <div className="px-4 pt-3 text-body2 text-textSecondary">{hint}</div>}
            </div>
        </SettingsPageLayout>
    );
};

export const WalletNotificationsSettingsPage: FC<{ compact?: boolean }> = ({ compact = false }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const navigate = useNavigate();
    const { data: enabled, isFetching } = useWalletNotificationsEnabled();
    const { mutate: setEnabled, isLoading } = useSetWalletNotificationsEnabled();

    return (
        <WalletNotificationsSettingsView
            compact={compact}
            enabled={!!enabled}
            disabled={enabled === undefined || isFetching || isLoading}
            // A page cannot see the system setting: it reports notifications allowed even when
            // the system hides them.
            hint={t(
                sdk.targetEnv === 'desktop'
                    ? 'push_settings_system_hint_app'
                    : 'push_settings_system_hint_browser'
            )}
            onToggle={checked =>
                setEnabled(checked, {
                    onError: e => {
                        console.error(e);
                        sdk.topMessage(t('push_settings_save_failed'));
                    }
                })
            }
            onBack={() => navigate(MultichainRoute.settings)}
        />
    );
};
