import { FC } from 'react';

import {
    MULTICHAIN_CHAIN_DISPLAY_ORDER,
    orderMultichainChains
} from '@tonkeeper/core/dist/chains/multichain-chain-order';

import { useTranslation } from '../../../hooks/translation';
import { FilterChips } from './FilterChips';
import { networkIcon, networkLabel } from './multichain-utils';

function chipLabel(code: string): string {
    return code === 'ton' ? 'TON' : networkLabel(code);
}

export const MultichainChainChips: FC<{
    /** `undefined` = the "All" chip. */
    value?: string;
    onChange: (chain?: string) => void;
    /** Chains to offer; defaults to every backend-supported chain. */
    chains?: readonly string[];
}> = ({ value, onChange, chains = MULTICHAIN_CHAIN_DISPLAY_ORDER }) => {
    const { t } = useTranslation();
    // Availability is flow-specific; display order is not. Keeping the
    // normalization here prevents callers from silently drifting apart.
    const orderedChains = orderMultichainChains(chains);

    return (
        <FilterChips<string | undefined>
            value={value}
            onChange={onChange}
            options={[
                { value: undefined, label: t('add_funds_chain_filter_all') },
                // Chains outside the local registry (backend-only networks)
                // get a label-only chip rather than a blank icon circle.
                ...orderedChains.map(code => ({
                    value: code,
                    label: chipLabel(code),
                    icon: networkIcon(code)
                }))
            ]}
        />
    );
};
