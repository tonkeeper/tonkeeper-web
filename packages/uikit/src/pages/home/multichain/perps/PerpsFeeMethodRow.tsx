import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';

/** The line under a funding form's fee that names what pays the network fee and opens the picker. */
export const PerpsFeeMethodRow: FC<{ title: string; onClick: () => void; disabled?: boolean }> = ({
    title,
    onClick,
    disabled
}) => {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="flex min-w-0 cursor-pointer items-center gap-1 text-label2 text-textSecondary transition-opacity duration-100 hover:opacity-80 disabled:cursor-default disabled:hover:opacity-100"
        >
            <span className="shrink-0">{t('send_network_fee')}</span>
            <span className="min-w-0 truncate text-textPrimary">{title}</span>
            <IcChevronRight16 className="size-4 shrink-0" />
        </button>
    );
};
