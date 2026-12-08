import { FC, ReactNode } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcEtfs28 from '../../../../icons/components/IcEtfs28';
import IcPerps28 from '../../../../icons/components/IcPerps28';
import IcTokens28 from '../../../../icons/components/IcTokens28';
import IcTrade28 from '../../../../icons/components/IcTrade28';

const ServiceCard: FC<{ icon: ReactNode; label: string; onClick: () => void }> = ({
    icon,
    label,
    onClick
}) => (
    <button
        type="button"
        onClick={onClick}
        className="flex w-[89px] cursor-pointer flex-col items-center gap-2 px-0.5 py-2 transition-opacity duration-100 hover:opacity-80"
    >
        <span className="flex size-16 items-center justify-center rounded-2xl bg-backgroundContent text-accentBlue [&>svg]:size-[34px]">
            {icon}
        </span>
        <span className="w-full truncate text-center text-body3 text-textPrimary">{label}</span>
    </button>
);

/**
 * Entry points on top of the Trade tab: the Tokens, Stocks and ETFs categories
 * of the Crypto catalog, and Perps when the account has it.
 */
export const TradeServicesRow: FC<{
    onOpenCategory: (category: 'tokens' | 'stocks' | 'etfs') => void;
    onOpenPerps?: () => void;
}> = ({ onOpenCategory, onOpenPerps }) => {
    const { t } = useTranslation();

    return (
        <div className="-mx-1 flex items-start justify-between pb-2">
            <ServiceCard
                icon={<IcTokens28 />}
                label={t('trade_service_tokens')}
                onClick={() => onOpenCategory('tokens')}
            />
            {onOpenPerps && (
                <ServiceCard
                    icon={<IcPerps28 />}
                    label={t('trade_service_perps')}
                    onClick={onOpenPerps}
                />
            )}
            <ServiceCard
                icon={<IcTrade28 />}
                label={t('trade_service_stocks')}
                onClick={() => onOpenCategory('stocks')}
            />
            <ServiceCard
                icon={<IcEtfs28 />}
                label={t('trade_service_etfs')}
                onClick={() => onOpenCategory('etfs')}
            />
        </div>
    );
};
