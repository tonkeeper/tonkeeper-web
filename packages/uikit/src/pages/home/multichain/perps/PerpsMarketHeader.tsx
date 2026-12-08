import { FC, useState } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import IcEllipsis16 from '../../../../icons/components/IcEllipsis16';
import { MultichainRoute } from '../../../../libs/routes';
import { PerpsChartSettingsSheet } from './chart/PerpsChartSettingsSheet';
import { PerpsScreenHeader } from './PerpsScreenHeader';

/**
 * Market name over the `Perpetual` badge, which opens the Perps basics. The
 * button on the right opens the chart settings.
 */
export const PerpsMarketHeader: FC<{ name: string; onLearnBasics?: () => void }> = ({
    name,
    onLearnBasics
}) => {
    const { t } = useTranslation();
    const [settingsOpen, setSettingsOpen] = useState(false);

    return (
        <>
            <PerpsScreenHeader
                backTo={MultichainRoute.perps}
                title={name}
                titleSkeleton={{ w: 97, h: 20 }}
                caption={{ label: t('perps_perpetual'), onClick: onLearnBasics }}
                right={
                    <button
                        type="button"
                        aria-label={t('perps_chart_settings')}
                        onClick={() => setSettingsOpen(true)}
                        className="absolute right-4 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-buttonSecondaryBackground text-iconPrimary transition-colors duration-100 hover:bg-buttonSecondaryBackgroundHighlighted"
                    >
                        <IcEllipsis16 className="size-4" />
                    </button>
                }
            />
            <PerpsChartSettingsSheet isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </>
    );
};
