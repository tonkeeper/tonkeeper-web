import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';

/**
 * Asks before a payment that a fresh quote made smaller: what the user gets
 * now against what the screen showed. Accepting pays the new quote.
 */
export const PerpsPriceChangedAlert: FC<{
    isOpen: boolean;
    kind: 'deposit' | 'withdraw';
    /** What the new quote credits, formatted. */
    next: string;
    /** What the screen showed, formatted. */
    shown: string;
    onAccept: () => void;
    onClose: () => void;
}> = ({ isOpen, kind, next, shown, onAccept, onClose }) => {
    const { t } = useTranslation();
    return (
        <Modal isOpen={isOpen} onClose={onClose} heading={t('perps_form_price_changed_title')}>
            <p className="pb-4 text-center text-body1 text-textSecondary">
                {t('perps_form_price_changed_message', { next, shown })}
            </p>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button variant="primaryBlue" size="large" fullWidth onClick={onAccept}>
                        {t(
                            kind === 'deposit'
                                ? 'perps_form_price_changed_deposit'
                                : 'perps_form_price_changed_withdraw'
                        )}
                    </Button>
                    <Button variant="secondary" size="large" fullWidth onClick={onClose}>
                        {t('cancel')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};
