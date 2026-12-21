import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';

/**
 * Asks before a deposit whose network fee cannot be priced until its approval
 * is sent. Accepting is the user's agreement to that fee; the payment is
 * signed only after it.
 */
export const PerpsUnknownFeeAlert: FC<{
    isOpen: boolean;
    onAccept: () => void;
    onClose: () => void;
}> = ({ isOpen, onAccept, onClose }) => {
    const { t } = useTranslation();
    return (
        <Modal isOpen={isOpen} onClose={onClose} heading={t('perps_deposit_fees')}>
            <p className="pb-4 text-center text-body1 text-textSecondary">
                {t('perps_deposit_fee_unknown_warning')}
            </p>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button variant="primaryBlue" size="large" fullWidth onClick={onAccept}>
                        {t('perps_deposit')}
                    </Button>
                    <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                        {t('cancel')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
