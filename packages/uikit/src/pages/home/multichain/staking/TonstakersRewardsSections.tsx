import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';
import { PoolInfo } from '@tonkeeper/core/dist/tonApiV2';

import { SkeletonScope, useSkeletonMask } from '../../../../primitives';
import { useTranslation } from '../../../../hooks/translation';
import {
    TONSTAKERS_REWARDS_PREVIEW_COUNT,
    useHasTonstakersRewards,
    useSecondsUntil,
    useTonFiat,
    useTonstakersRewardsForecast,
    useTonstakersRewardsPreview
} from '../../../../state/staking/useTonstakersRewards';
import IcChevronRight16 from '../../../../icons/components/IcChevronRight16';
import { ListTitle } from '../ListTitle';
import { MultichainHint } from '../MultichainHint';
import { formatCoinAmount } from './staking-shared';
import { PLACEHOLDER_REWARD, TonstakersRewardRow } from './TonstakersRewardRow';
import { TonstakersRewardsHistoryModal } from './TonstakersRewardsHistoryModal';

const CARD =
    'rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]';

const MINUTE = 60;
const HOUR = 60 * MINUTE;

const useRoundEndsLabel = (roundEndSeconds: number | undefined): string => {
    const { t } = useTranslation();
    const left = useSecondsUntil(roundEndSeconds);
    if (left === undefined) return '';
    if (left < MINUTE) return t('staking_round_ends_soon');
    if (left >= HOUR - MINUTE / 2) {
        return t('staking_round_ends_in_hours', { count: Math.round(left / HOUR) });
    }
    return t('staking_round_ends_in_minutes', { count: Math.round(left / MINUTE) });
};

const UpcomingRewardSection: FC<{ pool: PoolInfo }> = ({ pool }) => {
    const { t } = useTranslation();
    const { data, isLoading } = useTonstakersRewardsForecast(pool);
    const { data: history } = useTonstakersRewardsPreview(pool);
    const upcoming = data?.upcoming;
    const endsLabel = useRoundEndsLabel(upcoming?.roundEndSeconds);
    const mask = useSkeletonMask(isLoading);

    if (!isLoading && !upcoming) return null;

    return (
        <section>
            <SkeletonScope loading={isLoading}>
                <ListTitle title={t('staking_upcoming_reward')} />
            </SkeletonScope>
            <div className={`${CARD} p-4`}>
                <div className="flex items-start justify-between gap-4 text-label1 text-textPrimary">
                    <span {...mask({ w: 110, h: 16 })} className="min-w-0 truncate">
                        {history?.totalCount === 0
                            ? t('staking_first_reward')
                            : t('staking_current_round')}
                    </span>
                    <span {...mask({ w: 80, h: 16 })} className="shrink-0">
                        {upcoming && `≈ ${formatCoinAmount(upcoming.amount)}`}
                    </span>
                </div>
                <div {...mask({ w: 120 })} className="truncate text-body2 text-textSecondary">
                    {endsLabel}
                </div>
            </div>
        </section>
    );
};

const RewardsHistorySection: FC<{ pool: PoolInfo }> = ({ pool }) => {
    const { t } = useTranslation();
    const { data, isLoading } = useTonstakersRewardsPreview(pool);
    const [open, setOpen] = useState(false);
    const mask = useSkeletonMask(isLoading);

    if (!isLoading && (!data || data.items.length === 0)) return null;

    const rewards = data?.items.slice(0, TONSTAKERS_REWARDS_PREVIEW_COUNT) ?? [
        PLACEHOLDER_REWARD,
        PLACEHOLDER_REWARD,
        PLACEHOLDER_REWARD
    ];

    return (
        <section>
            <button
                type="button"
                disabled={isLoading}
                onClick={() => setOpen(true)}
                className="group flex w-full items-center gap-1 py-3 text-left enabled:cursor-pointer"
            >
                <span
                    {...mask({ w: 107, h: 24, r: 12 })}
                    className="min-w-0 flex-1 truncate text-label1 text-textPrimary"
                >
                    {t('staking_rewards_history')}
                </span>
                <span {...mask({ w: 100 })} className="shrink-0 text-body2 text-textSecondary">
                    {data?.total &&
                        t('staking_rewards_history_total', {
                            value: formatCoinAmount(data.total)
                        })}
                </span>
                {!isLoading && (
                    <IcChevronRight16 className="size-4 shrink-0 text-textSecondary opacity-60 transition-opacity duration-100 group-hover:opacity-100" />
                )}
            </button>
            <SkeletonScope loading={isLoading}>
                <div className={`${CARD} overflow-hidden`}>
                    {rewards.map((reward, idx) => (
                        <TonstakersRewardRow
                            key={`${reward.id}-${idx}`}
                            reward={reward}
                            divider={idx > 0}
                        />
                    ))}
                </div>
            </SkeletonScope>
            {open && <TonstakersRewardsHistoryModal onClose={() => setOpen(false)} />}
        </section>
    );
};

const CurrentRewardCard: FC<{ label: string; amount: BigNumber | undefined }> = ({
    label,
    amount
}) => {
    const mask = useSkeletonMask();
    const toFiat = useTonFiat();
    const fiat = amount && toFiat(amount);
    return (
        <div className={`${CARD} min-w-0 flex-1 p-4`}>
            <div className="text-body2 text-textSecondary">{label}</div>
            <div {...mask({ w: 90, h: 16 })} className="truncate text-label1 text-textPrimary">
                {amount && formatCoinAmount(amount)}
            </div>
            <div {...mask({ w: 60 })} className="truncate text-body2 text-textSecondary">
                {fiat}
            </div>
        </div>
    );
};

const CurrentRewardsSection: FC<{ pool: PoolInfo }> = ({ pool }) => {
    const { t } = useTranslation();
    const { data, isLoading } = useTonstakersRewardsForecast(pool);
    const current = data?.current;

    if (!isLoading && !current) return null;

    return (
        <section>
            <div className="flex items-center py-3">
                <span className="text-label1 text-textPrimary">{t('staking_current_rewards')}</span>
                <span className="flex pb-[3px] pl-1.5 pr-0.5 pt-[5px]">
                    <MultichainHint
                        label={t('staking_current_rewards')}
                        text={t('staking_rewards_hint')}
                    />
                </span>
            </div>
            <SkeletonScope loading={isLoading}>
                <div className="flex gap-2">
                    <CurrentRewardCard
                        label={t('staking_rewards_monthly')}
                        amount={current?.monthly}
                    />
                    <CurrentRewardCard
                        label={t('staking_rewards_yearly')}
                        amount={current?.yearly}
                    />
                </div>
            </SkeletonScope>
        </section>
    );
};

/**
 * Tonstakers-only blocks of the position page: the reward of the round in
 * progress, the latest credited rewards and the Monthly / Yearly estimate.
 * Each block hides itself when its data is missing or fails to load.
 */
export const TonstakersRewardsSections: FC<{ pool: PoolInfo }> = ({ pool }) => {
    if (!useHasTonstakersRewards(pool)) return null;
    return (
        <>
            <UpcomingRewardSection pool={pool} />
            <RewardsHistorySection pool={pool} />
            <CurrentRewardsSection pool={pool} />
        </>
    );
};
