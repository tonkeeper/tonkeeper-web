import { FC, useMemo, useRef } from 'react';

import { useAnalyticsTrack } from '../../../../hooks/analytics';
import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import { usePerpsTermsLink } from '../../../../state/legal';
import {
    PERPS_STORY_ID,
    PerpsStoryPage,
    usePerpsStory
} from '../../../../state/perps/usePerpsStory';
import { PerpsIntroCarousel } from './PerpsIntroCarousel';
import { LIGHTER_TERMS_URL } from './PerpsRiskDisclosure';
import type { PerpsTermsLinks } from './PerpsSkipIntroAlert';

/**
 * The backend `perps` story. `consent` is the first entry: it ends with the
 * agreement page, and when the backend sends none (or nothing at all) with
 * the risk disclosure, so Perps never stays out of reach. `basics` is the
 * story without its agreement.
 */
export const PerpsIntro: FC<
    | { mode: 'consent'; onAccept: () => void; onClose: () => void }
    | { mode: 'basics'; onAccept?: undefined; onClose: () => void }
> = ({ mode, onAccept, onClose }) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const track = useAnalyticsTrack();
    const termsLink = usePerpsTermsLink();
    const { data: story, isLoading } = usePerpsStory();

    const pages = useMemo<PerpsStoryPage[]>(() => {
        if (isLoading) return [];
        const risks: PerpsStoryPage = {
            title: t('perps_risk_disclosure_title'),
            description: t('perps_risk_disclosure_text'),
            button: t('perps_start_trading'),
            // The built-in stand-in has no backend target; its button opens Perps.
            buttonAction: { type: 'deeplink', payload: 'tonkeeper://perps' }
        };
        const basics = story?.basics ?? [];
        if (mode === 'consent') return [...basics, story?.agreement ?? risks];
        return basics.length > 0
            ? basics
            : [{ ...risks, button: undefined, buttonAction: undefined }];
    }, [isLoading, mode, story, t]);

    const terms = useMemo<PerpsTermsLinks>(
        () => ({ lighterUrl: LIGHTER_TERMS_URL, keeperUrl: termsLink }),
        [termsLink]
    );

    // Sent with the first page view, not on mount: the carousel reports its
    // first page before this component's own effects run, and the open must
    // come first in the flow.
    const opened = useRef(false);
    const onPageView = (index: number) => {
        if (!opened.current) {
            opened.current = true;
            void track({
                eventName: 'story_open',
                story_id: PERPS_STORY_ID,
                from: mode === 'consent' ? 'required' : 'deep-link'
            });
        }
        void track({
            eventName: 'story_page_view',
            story_id: PERPS_STORY_ID,
            page_number: index + 1
        });
    };

    const onButtonClick = (index: number) => {
        const page = pages[index];
        if (!page?.button || !page.buttonAction) return;
        void track({
            eventName: 'story_click',
            story_id: PERPS_STORY_ID,
            page_number: index + 1,
            button_type: page.buttonAction.type,
            button_payload: page.buttonAction.payload,
            button_title: page.button
        });
    };

    return (
        <PerpsIntroCarousel
            isOpen
            pages={pages}
            loading={isLoading}
            terms={mode === 'consent' ? terms : undefined}
            onOpenLink={url => void sdk.openPage(url)}
            onAccept={onAccept}
            onClose={onClose}
            onPageView={onPageView}
            onButtonClick={onButtonClick}
            onSkipAlertAnswer={(outcome, index) =>
                void track({
                    eventName: 'story_close_alert',
                    story_id: PERPS_STORY_ID,
                    page_number: index + 1,
                    outcome
                })
            }
        />
    );
};
