import React, { useMemo } from 'react';
import { BRAND_CONFIG } from '@tonkeeper/core/dist/config/brand';
import { FiatCurrencies } from '@tonkeeper/core/dist/entries/fiat';
import { useAppContext } from '../../hooks/appContext';
import { useAppSdk } from '../../hooks/appSdk';
import { useTranslation } from '../../hooks/translation';
import { relative, SettingsRoute } from '../../libs/routes';
import { MessageIcon, NotificationIcon } from '../Icon';
import { SettingsItem, SettingsList } from './SettingsList';
import { useNavigate } from '../../hooks/router/useNavigate';
import { CellRightIcon } from './SettingsIcons';
import { Switch } from '../../primitives';
import {
    useExtensionOpenInWindow,
    useMutateExtensionOpenInWindow
} from '../../state/extension-window-mode';

export const ThemeSettings = () => {
    const sdk = useAppSdk();
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();

    const { fiat } = useAppContext();
    const { data: openInWindow = false } = useExtensionOpenInWindow();
    const { mutate: setOpenInWindow } = useMutateExtensionOpenInWindow();
    const fiatDisplay = fiat === FiatCurrencies.GRAM ? BRAND_CONFIG.coinSymbol : fiat;

    const secondaryItems = useMemo(() => {
        const items: SettingsItem[] = [];

        if (sdk.notifications) {
            items.push({
                name: t('settings_notifications'),
                icon: <NotificationIcon />,
                action: () => navigate(relative(SettingsRoute.notification))
            });
        }
        items.push({
            name: t('settings_primary_currency'),
            icon: fiatDisplay,
            action: () => navigate(relative(SettingsRoute.fiat))
        });

        if (sdk.linksInterceptorAvailable) {
            items.push({
                name: t('settings_intercept_links'),
                icon: <CellRightIcon />,
                action: () => navigate(relative(SettingsRoute.interceptLinks))
            });
        }

        if (sdk.openInSeparateWindowAvailable) {
            items.push({
                name: t('settings_open_in_separate_window'),
                icon: (
                    <div className="pointer-events-none">
                        <Switch checked={openInWindow} />
                    </div>
                ),
                action: () => setOpenInWindow(!openInWindow)
            });
        }

        if (i18n.enable) {
            items.push({
                name: t('Localization'),
                icon: <MessageIcon />,
                action: () => navigate(relative(SettingsRoute.localization))
            });
        }
        return items;
    }, [
        t,
        i18n.enable,
        navigate,
        fiatDisplay,
        sdk.notifications,
        sdk.linksInterceptorAvailable,
        sdk.openInSeparateWindowAvailable,
        openInWindow,
        setOpenInWindow
    ]);

    return <SettingsList items={secondaryItems} />;
};
