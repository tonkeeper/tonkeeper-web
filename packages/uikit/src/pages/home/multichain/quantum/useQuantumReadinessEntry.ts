import { useTranslation } from '../../../../hooks/translation';
import { useQuantumReadinessSummary } from '../../../../state/quantumReadiness';

/** What the settings row says; `undefined` while there is no row to show. */
export const useQuantumReadinessEntry = () => {
    const { t } = useTranslation();
    const summary = useQuantumReadinessSummary();
    if (!summary) return undefined;

    const { status, ready, total } = summary;
    const statusText = {
        'not-ready': t('quantum_readiness_status_not_ready'),
        partly: t('quantum_readiness_status_progress', { ready, total }),
        preparing: t('quantum_readiness_status_preparing'),
        ready: t('quantum_readiness_status_ready')
    }[status];

    return {
        title: t('quantum_readiness_settings_title'),
        subtitle: t(
            status === 'ready'
                ? 'quantum_readiness_settings_subtitle_ready'
                : 'quantum_readiness_settings_subtitle'
        ),
        statusText,
        isReady: status === 'ready'
    };
};
