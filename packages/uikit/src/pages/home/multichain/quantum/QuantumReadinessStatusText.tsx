import { FC } from 'react';

import { useTranslation } from '../../../../hooks/translation';
import { cn } from '../../../../libs/css';
import { QuantumReadinessStatus } from '../../../../state/quantumReadiness';

export const QUANTUM_READINESS_STATUS_KEY: Record<QuantumReadinessStatus, string> = {
    'not-ready': 'quantum_readiness_status_not_ready',
    preparing: 'quantum_readiness_status_preparing',
    ready: 'quantum_readiness_status_ready'
};

/** Right-hand value of the settings row: accent while there is something to do. */
export const QuantumReadinessStatusText: FC<{ status: QuantumReadinessStatus }> = ({ status }) => {
    const { t } = useTranslation();
    return (
        <span
            className={cn(
                'whitespace-nowrap text-right text-label1',
                status === 'not-ready' ? 'text-textAccent' : 'text-textSecondary'
            )}
        >
            {t(QUANTUM_READINESS_STATUS_KEY[status])}
        </span>
    );
};
