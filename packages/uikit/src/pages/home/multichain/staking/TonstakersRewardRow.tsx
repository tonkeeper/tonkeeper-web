import { FC } from 'react';
import BigNumber from 'bignumber.js';
import { TonstakersReward } from '@tonkeeper/core/dist/service/tonstakersRewardsService';
import { formatPercent } from '@tonkeeper/core/dist/utils/numberFormat';

import { cn } from '../../../../libs/css';
import { useSkeletonMask } from '../../../../primitives';
import { useTranslation } from '../../../../hooks/translation';
import IcPercentOutline28 from '../../../../icons/components/IcPercentOutline28';
import { formatHistoryTimestamp } from '../history/multichain-history-utils';
import { formatCoinAmount } from './staking-shared';

/** Stub row the loading state masks; its values never show. */
export const PLACEHOLDER_REWARD: TonstakersReward = {
    id: 'placeholder',
    timestampMs: 0,
    amount: new BigNumber(0),
    apyPercent: 0
};

/** One reward round: percent glyph, round APY, credited amount and date. */
export const TonstakersRewardRow: FC<{ reward: TonstakersReward; divider?: boolean }> = ({
    reward,
    divider
}) => {
    const {
        t,
        i18n: { language }
    } = useTranslation();
    const mask = useSkeletonMask();
    return (
        <div className={cn('flex items-start', divider && 'border-t border-separatorCommon')}>
            <span className="py-4 pl-4">
                <span className="flex size-11 items-center justify-center rounded-full bg-backgroundContentTint text-iconSecondary">
                    <IcPercentOutline28 className="size-7" />
                </span>
            </span>
            <span className="min-w-0 flex-1 p-4">
                <span className="flex items-start gap-4 text-label1">
                    <span {...mask({ w: 70, h: 16 })} className="min-w-0 flex-1 text-textPrimary">
                        {t('staking_reward')}
                    </span>
                    <span {...mask({ w: 80, h: 16 })} className="shrink-0 text-accentGreen">
                        +{formatCoinAmount(reward.amount)}
                    </span>
                </span>
                <span className="flex items-start gap-4 text-body2 text-textSecondary">
                    <span {...mask({ w: 90 })} className="min-w-0 flex-1 truncate">
                        {reward.apyPercent === undefined
                            ? ''
                            : t('staking_reward_apy', { value: formatPercent(reward.apyPercent) })}
                    </span>
                    <span {...mask({ w: 90 })} className="shrink-0">
                        {formatHistoryTimestamp(language, reward.timestampMs, new Date(), true)}
                    </span>
                </span>
            </span>
        </div>
    );
};
