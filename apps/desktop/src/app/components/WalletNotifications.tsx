import { useAppContext } from '@tonkeeper/uikit/dist/hooks/appContext';
import { useWalletNotificationsSync } from '@tonkeeper/uikit/dist/state/walletNotifications';
import { FC, useEffect } from 'react';
import { sendBackground } from '../../libs/backgroudService';

/** Hands the boot config's hosts to the main process and keeps the subscription current. */
export const WalletNotificationsSync: FC = () => {
    const { mainnetConfig } = useAppContext();
    const domain = mainnetConfig.multichain?.domain;
    const realtime = mainnetConfig.multichain?.realtime;

    useEffect(() => {
        sendBackground({ king: 'multichain-endpoints-set', domain, realtime }).catch(e =>
            console.warn('multichain endpoints not sent', e)
        );
    }, [domain, realtime]);

    useWalletNotificationsSync();
    return null;
};
