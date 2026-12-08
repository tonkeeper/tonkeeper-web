import { pinnedTonkeeperLink } from '@tonkeeper/core/dist/utils/pinnedLink';
import { useAppSdk } from '../hooks/appSdk';
import { useAppContext } from '../hooks/appContext';

export const useLegalLinks = () => {
    const sdk = useAppSdk();
    const { mainnetConfig } = useAppContext();

    const privacyLink = mainnetConfig?.privacy_policy;
    const proTermsLink = mainnetConfig.pro_terms_of_use;
    const usualTermsLink = mainnetConfig?.terms_of_use;

    const shouldUseProTerms = !!sdk.subscriptionService;

    return {
        termsLink: shouldUseProTerms ? proTermsLink : usualTermsLink,
        privacyLink
    };
};

const BUILT_IN_TERMS_LINK = 'https://tonkeeper.com/terms';
const BUILT_IN_PRO_TERMS_LINK = 'https://tonkeeper.com/pro-terms';

/**
 * The terms link of the Perps consent and risk windows. It never leaves
 * `tonkeeper.com`: a boot-config value on another host is replaced by the
 * link built into the app.
 */
export const usePerpsTermsLink = (): string => {
    const sdk = useAppSdk();
    const { mainnetConfig } = useAppContext();
    return sdk.subscriptionService
        ? pinnedTonkeeperLink(mainnetConfig?.pro_terms_of_use, BUILT_IN_PRO_TERMS_LINK)
        : pinnedTonkeeperLink(mainnetConfig?.terms_of_use, BUILT_IN_TERMS_LINK);
};
