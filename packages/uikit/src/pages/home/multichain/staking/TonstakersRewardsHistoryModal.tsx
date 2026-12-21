import { FC, useMemo, useState } from 'react';
import { TonstakersRewardsPeriod } from '@tonkeeper/core/dist/service/tonstakersRewardsService';

import { cn } from '../../../../libs/css';
import { SkeletonScope, useSkeletonMask } from '../../../../primitives';
import { BackButton } from '../../../../primitives/BackButton';
import { Modal } from '../../../../primitives/Modal';
import { useTranslation } from '../../../../hooks/translation';
import { useFetchNext } from '../../../../hooks/useFetchNext';
import {
    useTonFiat,
    useTonstakersRewardsHistory
} from '../../../../state/staking/useTonstakersRewards';
import { ModalCenterError } from '../../../../components/shared/ModalCenterState';
import IcChevronDown16 from '../../../../icons/components/IcChevronDown16';
import IcChevronUp16 from '../../../../icons/components/IcChevronUp16';
import IcExclamationmarkCircle28 from '../../../../icons/components/IcExclamationmarkCircle28';
import { SelectDropdown } from '../SelectPill';
import { formatCoinAmount } from './staking-shared';
import { PLACEHOLDER_REWARD, TonstakersRewardRow } from './TonstakersRewardRow';

const PERIOD_LABEL_KEYS: Record<TonstakersRewardsPeriod, string> = {
    all: 'staking_period_all_time',
    month: 'staking_period_1_month',
    'half-year': 'staking_period_6_months',
    year: 'staking_period_1_year'
};

const PeriodSelect: FC<{
    value: TonstakersRewardsPeriod;
    onChange: (value: TonstakersRewardsPeriod) => void;
}> = ({ value, onChange }) => {
    const { t } = useTranslation();
    const options = useMemo(
        () =>
            (Object.keys(PERIOD_LABEL_KEYS) as TonstakersRewardsPeriod[]).map(period => ({
                value: period,
                label: t(PERIOD_LABEL_KEYS[period])
            })),
        [t]
    );
    return (
        <SelectDropdown
            value={value}
            options={options}
            onChange={onChange}
            menuWidth={180}
            trigger={({ selected, open, toggle }) => (
                <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={open}
                    onClick={toggle}
                    className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-buttonTertiaryBackground px-4 text-label2 text-buttonTertiaryForeground transition-colors duration-100 hover:bg-buttonTertiaryBackgroundHighlighted"
                >
                    {selected?.label}
                    {open ? (
                        <IcChevronUp16 className="size-4" />
                    ) : (
                        <IcChevronDown16 className="size-4" />
                    )}
                </button>
            )}
        />
    );
};

/**
 * Full Tonstakers rewards history: the total for the chosen period and every
 * reward in it, 50 rows per page. A new period starts from an empty list, so
 * rows of the previous period never show under the new total.
 */
export const TonstakersRewardsHistoryModal: FC<{ onClose: () => void }> = ({ onClose }) => {
    const { t } = useTranslation();
    const [period, setPeriod] = useState<TonstakersRewardsPeriod>('all');
    const {
        data,
        isLoading,
        isError,
        refetch,
        hasNextPage,
        isFetchingNextPage,
        fetchNextPage,
        isFetching
    } = useTonstakersRewardsHistory(period);
    const sentinelRef = useFetchNext(hasNextPage && !isError, isFetchingNextPage, fetchNextPage);
    const toFiat = useTonFiat();
    const mask = useSkeletonMask(isLoading);

    const rewards = useMemo(() => data?.pages.flatMap(page => page.items) ?? [], [data]);
    const total = data?.pages[0]?.total;
    const fiat = total && toFiat(total);

    const failedFirstLoad = isError && !data;
    const failedMore = isError && !!data && !isFetching;

    return (
        <Modal isOpen onClose={onClose} bare variant="list">
            <header className="relative flex h-16 shrink-0 items-center justify-center px-16">
                <BackButton
                    onClick={onClose}
                    className="absolute left-2 top-1/2 -translate-y-1/2"
                />
                <div className="truncate text-h3 text-textPrimary">
                    {t('staking_rewards_history')}
                </div>
            </header>
            <div className="hide-scrollbar flex-1 overflow-y-auto px-4 pb-4">
                <div className="flex items-center gap-2 rounded-medium bg-backgroundContent py-4 pl-4 pr-4 [--tk-skeleton-fill:var(--tk-background-content-tint)]">
                    <div className="min-w-0 flex-1">
                        <div className="text-body2 text-textSecondary">
                            {t('staking_total_received')}
                        </div>
                        <div
                            {...mask({ w: 120, h: 24 })}
                            className="truncate text-h2 text-textPrimary"
                        >
                            {failedFirstLoad ? '—' : total && formatCoinAmount(total)}
                        </div>
                        <div
                            {...mask({ w: 60 })}
                            className="truncate text-body2 text-textSecondary"
                        >
                            {fiat ?? ' '}
                        </div>
                    </div>
                    <PeriodSelect value={period} onChange={setPeriod} />
                </div>

                {failedFirstLoad ? (
                    <ModalCenterError
                        icon={<IcExclamationmarkCircle28 />}
                        onRetry={() => refetch()}
                    />
                ) : (
                    <SkeletonScope loading={isLoading}>
                        <div
                            className={cn(
                                'mt-4 overflow-hidden rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]',
                                !isLoading && rewards.length === 0 && 'hidden'
                            )}
                        >
                            {(isLoading
                                ? [PLACEHOLDER_REWARD, PLACEHOLDER_REWARD, PLACEHOLDER_REWARD]
                                : rewards
                            ).map((reward, idx) => (
                                <TonstakersRewardRow
                                    key={`${reward.id}-${idx}`}
                                    reward={reward}
                                    divider={idx > 0}
                                />
                            ))}
                        </div>
                        {failedMore ? (
                            <button
                                type="button"
                                onClick={() => (hasNextPage ? fetchNextPage() : refetch())}
                                className="mt-2 w-full cursor-pointer py-3 text-center text-label2 text-textAccent transition-opacity duration-100 hover:opacity-80"
                            >
                                {t('staking_rewards_history_failed')} · {t('retry')}
                            </button>
                        ) : (
                            <div ref={sentinelRef} className="h-px" aria-hidden />
                        )}
                    </SkeletonScope>
                )}
            </div>
        </Modal>
    );
};
