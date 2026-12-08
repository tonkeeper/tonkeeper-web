import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcChevronRight12 from '../../../../icons/components/IcChevronRight12';

/** Stands in for the balance card where deposits and trading are off for the user's region. */
export const PerpsRegionBanner: FC<{ onLearnMore: () => void }> = ({ onLearnMore }) => {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col items-start rounded-medium bg-accentOrange px-4 py-3 text-constantBlack">
            <div className="text-label1">{t('perps_region_restricted_title')}</div>
            <div className="text-body2 opacity-[0.76]">{t('perps_region_restricted_banner')}</div>
            <button
                type="button"
                onClick={onLearnMore}
                className="flex items-center pt-1 text-label2 text-constantBlack"
            >
                {t('perps_region_restricted_learn_more')}
                <span className="px-0.5 pb-[3px] pt-[5px]">
                    <IcChevronRight12 className="size-3" />
                </span>
            </button>
        </div>
    );
};
