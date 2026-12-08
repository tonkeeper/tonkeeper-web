import { FC, useState } from 'react';

import { useAppSdk } from '../../../../hooks/appSdk';
import { useTranslation } from '../../../../hooks/translation';
import IcInformationCircle16 from '../../../../icons/components/IcInformationCircle16';
import { Button } from '../../../../primitives';
import { Modal, ModalFooter, ModalFooterPortal } from '../../../../primitives/Modal';
import { usePerpsTermsLink } from '../../../../state/legal';

export const LIGHTER_TERMS_URL = 'https://keeperwallet.com/terms/lighter';

const linkClass =
    'cursor-pointer text-body2 text-textAccent transition-opacity duration-100 hover:opacity-80';

const PerpsRiskDisclosureSheet: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();
    const sdk = useAppSdk();
    const termsLink = usePerpsTermsLink();

    return (
        <Modal isOpen={isOpen} onClose={onClose}>
            <div className="flex flex-col items-center gap-4 px-4 pb-4">
                <h2 className="px-4 text-center text-h2 text-textPrimary">
                    {t('perps_risk_disclosure_title')}
                </h2>
                <p className="w-full rounded-2xl bg-backgroundContent px-4 py-3 text-body2 text-textPrimary">
                    {t('perps_risk_disclosure_text')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                    <button
                        type="button"
                        className={linkClass}
                        onClick={() => sdk.openPage(LIGHTER_TERMS_URL)}
                    >
                        {t('perps_risk_disclosure_lighter_terms')}
                    </button>
                    <button
                        type="button"
                        className={linkClass}
                        onClick={() => sdk.openPage(termsLink)}
                    >
                        {t('perps_risk_disclosure_keeper_terms')}
                    </button>
                </div>
            </div>
            <ModalFooterPortal>
                <ModalFooter>
                    <Button variant="primaryBlue" size="large" fullWidth onClick={onClose}>
                        {t('multichain_collectibles_info_ok')}
                    </Button>
                </ModalFooter>
            </ModalFooterPortal>
        </Modal>
    );
};

/** `Risk Disclosure · Powered by Lighter` under a market, opening the disclosure sheet. */
export const PerpsRiskDisclosure: FC = () => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="mx-auto flex cursor-pointer items-center gap-1 px-4 pb-1 text-body2 text-textSecondary transition-opacity duration-100 hover:opacity-80"
            >
                <IcInformationCircle16 className="size-4 shrink-0" />
                {t('perps_risk_disclosure_footnote')}
            </button>
            {open && <PerpsRiskDisclosureSheet isOpen onClose={() => setOpen(false)} />}
        </>
    );
};
