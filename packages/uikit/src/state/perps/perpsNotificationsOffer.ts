import { IAppSdk } from '@tonkeeper/core/dist/AppSdk';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { useSyncExternalStore } from 'react';

let isOpen = false;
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
 * After an order goes to the venue, offers to turn on notifications, once per install and only
 * while they are off: the user is about to have orders, TP/SL and positions worth hearing about.
 */
export const offerPerpsNotifications = async (sdk: IAppSdk) => {
    const notifications = sdk.walletNotifications;
    if (!notifications || isOpen) return;
    if (await sdk.storage.get<boolean>(AppKey.PERPS_NOTIFICATIONS_OFFERED)) return;
    await sdk.storage.set(AppKey.PERPS_NOTIFICATIONS_OFFERED, true);
    if (await notifications.isEnabled()) return;
    setOpen(true);
};

const closePerpsNotificationsOffer = () => setOpen(false);

export const usePerpsNotificationsOffer = () => ({
    isOpen: useSyncExternalStore(subscribe, () => isOpen),
    close: closePerpsNotificationsOffer
});
