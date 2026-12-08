import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { Button } from '../../../../primitives';
import { PerpsTermsText } from './PerpsTermsText';

export interface PerpsTermsLinks {
    lighterUrl: string;
    /** Empty when the boot config has no terms of use: the name then shows as plain text. */
    keeperUrl: string;
}

/**
 * Asked on every way out of the first-entry intro. Continue takes the user
 * into Perps and counts as accepting the terms; Skip leaves without consent.
 */
export const PerpsSkipIntroAlert: FC<{
    terms: PerpsTermsLinks;
    onOpenLink: (url: string) => void;
    onSkip: () => void;
    onContinue: () => void;
}> = ({ terms, onOpenLink, onSkip, onContinue }) => {
    const { t } = useTranslation();

    return (
        <div
            role="alertdialog"
            aria-labelledby="perps-skip-intro-title"
            className="flex w-[300px] max-w-full flex-col gap-4 rounded-large bg-backgroundContent p-4"
        >
            <div className="flex flex-col gap-2">
                <h3 id="perps-skip-intro-title" className="text-h3 text-textPrimary">
                    {t('perps_skip_intro_title')}
                </h3>
                <PerpsTermsText
                    className="text-body2 text-textSecondary"
                    text={t('perps_skip_intro_message', {
                        lighterUrl: terms.lighterUrl,
                        keeperUrl: terms.keeperUrl
                    })}
                    onOpen={onOpenLink}
                />
            </div>
            <div className="flex gap-2">
                <Button variant="tertiary" size="medium" className="flex-1" onClick={onSkip}>
                    {t('perps_skip_intro_skip')}
                </Button>
                <Button variant="primaryBlue" size="medium" className="flex-1" onClick={onContinue}>
                    {t('continue')}
                </Button>
            </div>
        </div>
    );
};
