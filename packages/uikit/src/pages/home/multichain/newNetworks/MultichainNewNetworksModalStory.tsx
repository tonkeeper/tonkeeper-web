import { FC } from 'react';

import { NewMultichainNetwork } from '@tonkeeper/core/dist/service/multichainNewNetworks';

import { MultichainNewNetworksModal } from './MultichainNewNetworksModal';

const NETWORKS: NewMultichainNetwork[] = ['sol', 'robinhood', 'polygon', 'avax'];

export const MultichainNewNetworksModalStory: FC<{
    phase: 'loading' | 'added' | 'error';
    added?: NewMultichainNetwork[];
    onRetry?: () => void;
}> = ({ phase, added = NETWORKS, onRetry = () => {} }) => (
    <MultichainNewNetworksModal
        isOpen
        onClose={() => {}}
        onRetry={onRetry}
        networks={NETWORKS}
        phase={phase === 'added' ? { kind: 'added', networks: added } : { kind: phase }}
    />
);
