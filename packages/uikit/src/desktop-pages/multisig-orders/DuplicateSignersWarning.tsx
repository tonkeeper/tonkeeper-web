import { FC } from 'react';
import { Address } from '@ton/core';
import { useTranslation } from '../../hooks/translation';

const hasDuplicateSigners = (signers: string[]) => {
    const unique = new Set(
        signers.map(s => {
            try {
                return Address.parse(s).toRawString();
            } catch {
                return s;
            }
        })
    );
    return unique.size !== signers.length;
};

export const DuplicateSignersWarning: FC<{ signers: string[] | undefined }> = ({ signers }) => {
    const { t } = useTranslation();

    if (!signers || !hasDuplicateSigners(signers)) {
        return null;
    }

    return (
        <div className="mx-4 mb-2 rounded-medium bg-backgroundContent px-3 py-2 text-body2 text-accentRed">
            {t('multisig_duplicate_signers_warning')}
        </div>
    );
};
