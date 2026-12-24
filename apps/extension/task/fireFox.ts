import { ExtensionBuilder, notify } from './extension-builder';

const updateFireFoxManifest = (builder: ExtensionBuilder) => {
    const manifestFFData = builder.readManifest();

    builder.applyManifestVersion(manifestFFData);
    manifestFFData.background = {
        scripts: ['background.js']
    };

    // Firefox has no chrome.sidePanel — keep the classic toolbar popup entry there.
    delete manifestFFData.side_panel;
    manifestFFData.action = {
        ...manifestFFData.action,
        default_popup: 'index.html?source=default_popup'
    };

    manifestFFData.permissions = ['storage', 'unlimitedStorage', 'clipboardWrite', 'activeTab'];
    // Wallet notifications need a push service worker, which an MV2 background page is not.
    delete manifestFFData.optional_permissions;
    manifestFFData.host_permissions = ['<all_urls>'];

    manifestFFData.browser_specific_settings = {
        gecko: {
            id: 'wallet@tonkeeper.com',
            strict_min_version: '109.0'
        }
    };

    builder.writeManifest(manifestFFData);
};

export async function buildFirefox() {
    const builder = new ExtensionBuilder('firefox');

    notify(`Create FireFox Build ${builder.version}`);

    await builder.build({
        REACT_APP_EXTENSION_TYPE: 'FireFox',
        REACT_APP_STORE_URL: 'https://addons.mozilla.org/en-US/firefox/addon/tonkeeper/'
    });

    updateFireFoxManifest(builder);

    builder.archive();

    console.log('Chrome build successfully created');
}
