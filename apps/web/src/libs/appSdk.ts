import copyToClipboard from 'copy-to-clipboard';
import { BaseApp } from '@tonkeeper/core/dist/AppSdk';
import { safeWindowOpen } from '@tonkeeper/core/dist/utils/common';

import { BrowserStorage } from './storage';
import { NEW_ORIGIN } from '../migration/config';
import { disableScroll, enableScroll, getScrollbarWidth } from './scroll';
import { createWebPushNotifications, isWebPushSupported } from './webPush';

function iOS() {
    return (
        ['iPad Simulator', 'iPhone Simulator', 'iPod Simulator', 'iPad', 'iPhone', 'iPod'].includes(
            navigator.platform
        ) ||
        // iPad on iOS 13 detection
        (navigator.userAgent.includes('Mac') && 'ontouchend' in document)
    );
}

export class BrowserAppSdk extends BaseApp {
    constructor() {
        super(new BrowserStorage());
    }

    copyToClipboard = (value: string, notification?: string) => {
        copyToClipboard(value);

        this.topMessage(notification);
    };
    openPage = async (url: string) => {
        safeWindowOpen(url, this.authorizedOpenUrlProtocols);
    };

    disableScroll = disableScroll;
    enableScroll = enableScroll;
    getScrollbarWidth = getScrollbarWidth;
    getKeyboardHeight = () => 0;

    isIOs = iOS;
    isStandalone = () => iOS() && ((window.navigator as any).standalone as boolean);

    version = __APP_VERSION__;

    targetEnv = 'web' as const;

    walletNotifications = isWebPushSupported()
        ? createWebPushNotifications(this.storage)
        : undefined;

    signerReturnUrl = `${NEW_ORIGIN}/`;

    authorizedOpenUrlProtocols = ['http:', 'https:', 'tg:', 'mailto:', 'tonsign:'];
}
