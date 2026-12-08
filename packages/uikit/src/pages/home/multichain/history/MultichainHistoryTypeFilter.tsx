import { FC } from 'react';

import { MultichainActivityTypeFilter } from '@tonkeeper/core/dist/service/multichainActivityService';

import { cn } from '../../../../libs/css';
import { useTranslation } from '../../../../hooks/translation';
import { SelectPill } from '../SelectPill';

/**
 * What the history feed's type pill can narrow to. `undefined` is All Types.
 * The activity kinds map to the backend `activity_type` query, `perps` to its
 * umbrella over every `perps.*` kind; `spam` is the backend spam
 * classification instead (a spam transfer still has a kind, so the two axes
 * are independent), and All excludes it.
 */
export type MultichainHistoryTypeFilterValue = 'send' | 'receive' | 'swap' | 'perps' | 'spam';

/**
 * @param withPerps the feed may list perps rows: All Types and Perpetuals
 * then ask the backend for them, which it otherwise leaves out.
 */
export function historyTypeFilterToQuery(
    value: MultichainHistoryTypeFilterValue | undefined,
    withPerps = false
): {
    activityType?: MultichainActivityTypeFilter;
    spam: boolean;
    showPerps: boolean;
} {
    if (value === 'spam') return { spam: true, showPerps: false };
    const showPerps = withPerps && (value === undefined || value === 'perps');
    return { activityType: value, spam: false, showPerps };
}

function optionLabelKey(option: MultichainHistoryTypeFilterValue | undefined): string {
    switch (option) {
        case 'send':
            return 'transaction_type_sent';
        case 'receive':
            return 'transaction_type_receive';
        case 'swap':
            return 'multichain_history_swap';
        case 'perps':
            return 'multichain_history_type_perps';
        case 'spam':
            return 'spam_action';
        default:
            return 'multichain_history_type_all';
    }
}

export interface MultichainHistoryTypeFilterProps {
    value?: MultichainHistoryTypeFilterValue;
    onChange: (value?: MultichainHistoryTypeFilterValue) => void;
    compact?: boolean;
    /** Offers Perpetuals, between Swap and Spam as on iOS. */
    withPerps?: boolean;
}

/**
 * History feed type filter: the shared {@link SelectPill} floating over the
 * bottom of the feed, so its menu opens upwards.
 */
export const MultichainHistoryTypeFilter: FC<MultichainHistoryTypeFilterProps> = ({
    value,
    onChange,
    compact = false,
    withPerps = false
}) => {
    const { t } = useTranslation();
    const options: (MultichainHistoryTypeFilterValue | undefined)[] = [
        undefined,
        'send',
        'receive',
        'swap',
        ...(withPerps ? (['perps'] as const) : []),
        'spam'
    ];
    const position = compact ? 'sticky bottom-0 mt-auto' : 'fixed inset-x-0 bottom-0';

    return (
        <div className={cn('z-10 flex justify-center px-4 pb-6 pt-2', position)}>
            <SelectPill
                value={value}
                options={options.map(option => ({
                    value: option,
                    label: t(optionLabelKey(option))
                }))}
                onChange={onChange}
                variant="tertiary"
                menuPosition="above-center"
            />
        </div>
    );
};
