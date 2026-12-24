/**
 * The background service worker - a script with run inside browser
 * The service is responsible to manage input and output events or requests from DApps and PopUp
 */

import './wallet-core-wasm-path';
import browser from 'webextension-polyfill';
import {
    handleDAppConnection,
    subscriptionDAppNotifications
} from './libs/service/backgroundDAppService';
import { handlePopUpConnection } from './libs/service/backgroundPopUpService';
import { subscriptionProxyNotifications } from './libs/service/backgroundProxyService';
import { customPopupManager } from './libs/background/custom-popup-manager';
import { ExtensionStorage } from './libs/storage';
import { AppKey } from '@tonkeeper/core/dist/Keys';
import { getExtensionOpenInWindow } from '@tonkeeper/core/dist/service/extensionWindowModeService';
import { listenWalletPushes } from './libs/background/walletPush';

// Push and click listeners must be set in the first run of the worker script.
listenWalletPushes(self as unknown as Parameters<typeof listenWalletPushes>[0]);

const DEFAULT_POPUP_PAGE = 'index.html?source=default_popup';

async function getShouldOpenSystemPopup() {
    try {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });

        let win;
        if (tab && tab.windowId !== undefined) {
            win = await browser.windows.get(tab.windowId);
        } else {
            win = await browser.windows.getLastFocused();
        }

        const os = (await browser.runtime.getPlatformInfo()).os;

        // macOS and linux browsers provide ugly behavior of custom popup when browser is opened in fullscreen mode.
        // for these cases we open default popup
        return win?.state === 'fullscreen' && os !== 'win';
    } catch {
        return false;
    }
}

/**
 * Chrome (114+) renders the app as a full-height side panel opened by the
 * toolbar icon, unless the user chose the separate window. In that mode the
 * toolbar icon opens the default popup page, which sends `DECIDE_MODE` and so
 * gets the full-screen fallback of `getShouldOpenSystemPopup`. Browsers without
 * the API (Firefox keeps `default_popup`; older Chromium falls through to
 * `onClicked`) always use the separate-window flow.
 */
const sidePanel = (
    globalThis as {
        chrome?: {
            sidePanel?: { setPanelBehavior(o: { openPanelOnActionClick: boolean }): Promise<void> };
        };
    }
).chrome?.sidePanel;

if (sidePanel) {
    const storage = new ExtensionStorage();
    const applyOpenMode = (openInWindow: boolean) =>
        Promise.all([
            sidePanel.setPanelBehavior({ openPanelOnActionClick: !openInWindow }),
            browser.action.setPopup({ popup: openInWindow ? DEFAULT_POPUP_PAGE : '' })
        ]).catch(console.error);

    getExtensionOpenInWindow(storage).then(applyOpenMode, () => applyOpenMode(false));

    browser.storage.onChanged.addListener((changes, areaName) => {
        const change = changes[AppKey.EXTENSION_OPEN_IN_WINDOW];
        if (areaName === 'local' && change) {
            applyOpenMode(change.newValue === true);
        }
    });
} else {
    browser.action.onClicked.addListener(() => customPopupManager.openPopup('icon-click'));
}

browser.runtime.onMessage.addListener(async msg => {
    if (msg?.type === 'DECIDE_MODE') {
        const openCustomPopup = !(await getShouldOpenSystemPopup());
        if (openCustomPopup) {
            customPopupManager.openPopup('icon-click');

            // default popup will receive this and execute window.close inside to close itself
            return { willOpenCustomPopup: true };
        } else {
            // default popup is already opened, we just need to close custom popup instances if any
            await customPopupManager.closePopupOpenedByOpener('icon-click');

            // default popup will receive this and proceed to render app inside
            return { willOpenCustomPopup: false };
        }
    }
});

browser.runtime.onConnect.addListener(port => {
    if (port.name === 'TonkeeperUI') {
        /**
         * Subscribing to events from PopUp UI
         * The background script is a kind of backend with responsible
         * to processing requests and store secure data in memory store.
         */
        handlePopUpConnection(port);
    }

    if (port.name === 'TonkeeperContentScript') {
        /**
         * Subscribing to events from dApps
         * The background is responsible to be as a service or middleware,
         * it could completely handle request or open notification modal to user confirmations.
         */
        handleDAppConnection(port);
    }
});

/**
 * Subscribing to update events and send it to dApps
 */
subscriptionDAppNotifications();

/**
 * Set-up browser proxy and subscription to change events;
 */
subscriptionProxyNotifications();
