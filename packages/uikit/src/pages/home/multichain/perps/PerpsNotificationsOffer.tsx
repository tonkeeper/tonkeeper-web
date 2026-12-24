import { FC } from 'react';

import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import IcBell28 from '../../../../icons/components/IcBell28';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { usePerpsNotificationsOffer } from '../../../../state/perps/perpsNotificationsOffer';
import { useSetWalletNotificationsEnabled } from '../../../../state/walletNotifications';

/** Offers to turn on Trading notifications after an order; opened by `offerPerpsNotifications`. */
export const PerpsNotificationsOffer: FC<{
    isOpen: boolean;
    onClose: () => void;
    onEnable: () => void;
    isEnabling: boolean;
}> = ({ isOpen, onClose, onEnable, isEnabling }) => {
    const { t } = useTranslation();

    return (
        <Modal isOpen={isOpen} onClose={onClose} mobileHeight="auto">
            <div className="flex flex-col items-center">
                <div className="pb-3">
                    <IcBell28 className="size-[84px] text-iconPrimary" />
                </div>
                <div className="flex w-full flex-col items-center gap-1 px-6 pb-4 text-center">
                    <h2 className="text-h2 text-textPrimary">
                        {t('reminder_notifications_title')}
                    </h2>
                    <p className="text-body1 text-textSecondary">
                        {t('push_settings_trading_subtitle')}
                    </p>
                </div>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    <div className="flex w-full flex-col gap-2">
                        <Button
                            variant="primaryBlue"
                            size="large"
                            fullWidth
                            loading={isEnabling}
                            onClick={onEnable}
                        >
                            {t('reminder_notifications_enable_button')}
                        </Button>
                        <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                            {t('reminder_notifications_later_button')}
                        </Button>
                    </div>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};

export const PerpsNotificationsOfferHost: FC = () => {
    const sdk = useAppSdk();
    const { t } = useTranslation();
    const { isOpen, close } = usePerpsNotificationsOffer();
    const { mutateAsync, isLoading } = useSetWalletNotificationsEnabled();

    const enable = async () => {
        try {
            await mutateAsync(true);
            close();
        } catch {
            sdk.topMessage(t('push_settings_save_failed'));
        }
    };

    return (
        <PerpsNotificationsOffer
            isOpen={isOpen}
            onClose={close}
            onEnable={enable}
            isEnabling={isLoading}
        />
    );
};
