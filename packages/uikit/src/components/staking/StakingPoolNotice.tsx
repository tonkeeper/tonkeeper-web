import { FC } from 'react';

import { cn } from '../../libs/css';
import { useTranslation } from '../../hooks/translation';
import IcExclamationmarkCircle16 from '../../icons/components/IcExclamationmarkCircle16';
import { StakingPoolNoticeKind, stakingPoolNoticeKey } from '../../state/staking/stakingPoolAccess';

export const StakingPoolNotice: FC<{ kind: StakingPoolNoticeKind; className?: string }> = ({
    kind,
    className
}) => {
    const { t } = useTranslation();
    return (
        <div
            className={cn(
                'flex w-full items-center justify-between gap-6 rounded-small bg-[color-mix(in_srgb,var(--tk-accent-orange)_16%,transparent)] py-2 pl-3 pr-4 text-left text-body3 text-accentOrange',
                className
            )}
        >
            <span>{t(stakingPoolNoticeKey(kind))}</span>
            <IcExclamationmarkCircle16 className="size-4 shrink-0" />
        </div>
    );
};
