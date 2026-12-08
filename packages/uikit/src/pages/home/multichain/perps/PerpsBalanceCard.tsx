import { FC, ReactNode } from 'react';

import { PerpsAccountState } from '@tonkeeper/core/dist/service/perps/perpsAccount';
import { formatPerpsUsd } from '@tonkeeper/core/dist/service/perps/perpsFormat';

import { Button, useSkeletonMask } from '../../../../primitives';
import { useTranslation } from '../../../../hooks/translation';
import IcMinus16 from '../../../../icons/components/IcMinus16';
import IcPlusAlternate16 from '../../../../icons/components/IcPlusAlternate16';
import { PerpsIconBadge } from './PerpsIconBadge';

/**
 * The `Perps balance` card: free funds, with a Deposit button until the
 * account is active and the withdraw / deposit pair after, and under them
 * the rows of `children`, such as withdrawals on their way. `undefined`
 * state is the resolving look.
 */
export const PerpsBalanceCard: FC<{
    state: PerpsAccountState | undefined;
    onDeposit?: () => void;
    onWithdraw?: () => void;
    /** The trading key is being made ready before Withdraw opens. */
    withdrawLoading?: boolean;
    children?: ReactNode;
}> = ({ state, onDeposit, onWithdraw, withdrawLoading, children }) => {
    const { t } = useTranslation();
    const mask = useSkeletonMask(state === undefined);
    const active = state?.kind === 'active';
    const balanceMask = useSkeletonMask(
        state === undefined || (active && state.availableBalance === undefined)
    );

    return (
        <div className="overflow-hidden rounded-medium bg-backgroundContent [--tk-skeleton-fill:var(--tk-background-content-tint)]">
            <div className="flex items-center gap-4 p-4">
                <PerpsIconBadge />
                <div className="min-w-0 flex-1">
                    <div
                        {...balanceMask({ w: 76, h: 24 })}
                        className="truncate text-label1 text-textPrimary"
                    >
                        {formatPerpsUsd((active && state.availableBalance) || 0)}
                    </div>
                    <div className="truncate text-body2 text-textSecondary">
                        {t('perps_balance')}
                    </div>
                </div>
                {state === undefined ? (
                    <span {...mask({ w: 84, h: 36, r: 18 })} className="block shrink-0" />
                ) : active ? (
                    <div className="flex shrink-0 items-center gap-3">
                        <Button
                            aria-label={t('perps_withdraw')}
                            variant="tertiary"
                            size="small"
                            leftIcon={<IcMinus16 />}
                            loading={withdrawLoading}
                            onClick={onWithdraw}
                        />
                        <Button
                            aria-label={t('perps_deposit')}
                            variant="primaryBlue"
                            size="small"
                            leftIcon={<IcPlusAlternate16 />}
                            onClick={onDeposit}
                        />
                    </div>
                ) : (
                    <Button
                        variant="primaryBlue"
                        size="small"
                        onClick={onDeposit}
                        className="shrink-0"
                    >
                        {t('perps_deposit')}
                    </Button>
                )}
            </div>
            {children}
        </div>
    );
};
