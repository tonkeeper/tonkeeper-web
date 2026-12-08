import { FC } from 'react';

import { useTranslation } from '../../../../../hooks/translation';
import {
    usePerpsChartTradeMarkers,
    useSetPerpsChartTradeMarkers
} from '../../../../../state/perps/usePerpsChartTradeMarkers';
import { MultichainFiltersSheet } from '../../MultichainFiltersSheet';

/** Chart settings: whether the chart marks the account's trades. */
export const PerpsChartSettingsSheet: FC<{ isOpen: boolean; onClose: () => void }> = ({
    isOpen,
    onClose
}) => {
    const { t } = useTranslation();
    const { data: shown = true } = usePerpsChartTradeMarkers();
    const { mutate: setShown } = useSetPerpsChartTradeMarkers();
    return (
        <MultichainFiltersSheet
            isOpen={isOpen}
            onClose={onClose}
            title={t('perps_chart_settings')}
            variant="alert"
            toggles={[
                {
                    title: t('perps_chart_trade_markers'),
                    subtitle: t('perps_chart_trade_markers_description'),
                    checked: shown,
                    onChange: setShown
                }
            ]}
        />
    );
};
