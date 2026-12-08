import { FC, useEffect } from 'react';

import { useAnalyticsTrack } from '../../../../hooks/analytics';
import { useTranslation } from '../../../../hooks/translation';
import IcGlobe84 from '../../../../icons/components/IcGlobe84';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { usePerpsRegionSheet } from '../../../../state/perps/perpsRegionSheet';

/** Says that deposits and trading are off for the user's region, and what a VPN user can do. */
export const PerpsRegionSheet: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();

    return (
        <Modal isOpen={isOpen} onClose={onClose} mobileHeight="auto">
            <div className="flex flex-col items-center">
                <div className="pb-3">
                    <IcGlobe84 className="size-[84px] text-iconPrimary" />
                </div>
                <div className="flex w-full flex-col items-center gap-1 px-6 pb-4 text-center">
                    <h2 className="text-h2 text-textPrimary">
                        {t('perps_region_restricted_title')}
                    </h2>
                    <p className="text-body1 text-textSecondary">
                        {t('perps_region_restricted_caption')}
                    </p>
                </div>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button variant="primaryBlue" size="large" fullWidth onClick={onClose}>
                        {t('perps_region_restricted_got_it')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};

/** The one region sheet of the Perps screens, opened through `openPerpsRegionSheet`. */
export const PerpsRegionSheetHost: FC = () => {
    const { isOpen, cause, close } = usePerpsRegionSheet();
    const track = useAnalyticsTrack();
    // A sheet left open by a screen that is gone would show again on the way back.
    useEffect(() => close, [close]);
    useEffect(() => {
        if (!isOpen || !cause) return;
        void track({
            eventName: 'perps_region_restricted_shown',
            surface: 'sheet',
            source: cause.source,
            flow: cause.flow
        });
    }, [isOpen, cause, track]);
    return <PerpsRegionSheet isOpen={isOpen} onClose={close} />;
};
