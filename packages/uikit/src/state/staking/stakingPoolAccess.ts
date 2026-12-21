import { PoolImplementationType, PoolInfo } from '@tonkeeper/core/dist/tonApiV2';
import { findListedPool, useStakingPools } from './useStakingPools';
import { useStakingPosition } from './useStakingPosition';

/**
 * - `allowed`: withdraw as usual.
 * - `allowed-unverified`: a Whales or TF pool that is not verified; the user can still
 *   take their own funds out.
 * - `external`: a liquid pool without a liquid jetton from the verified list, so the app
 *   has no trusted jetton to unstake.
 * - `pools-error`: a liquid pool, and the verified list failed to load.
 */
export type StakingWithdrawAccess =
    | 'allowed'
    | 'allowed-unverified'
    | 'external'
    | 'pools-error'
    | 'loading';

export const stakingWithdrawAccess = (
    pool: PoolInfo,
    verifiedPools: PoolInfo[] | undefined,
    isPoolsError: boolean
): StakingWithdrawAccess => {
    switch (pool.implementation) {
        case PoolImplementationType.Whales:
        case PoolImplementationType.Tf:
            return pool.verified ? 'allowed' : 'allowed-unverified';
        case PoolImplementationType.LiquidTf:
            if (!verifiedPools) return isPoolsError ? 'pools-error' : 'loading';
            return findListedPool(verifiedPools, pool.address)?.liquidJettonMaster
                ? 'allowed'
                : 'external';
        default:
            return 'external';
    }
};

export const isStakingWithdrawAllowed = (access: StakingWithdrawAccess) =>
    access === 'allowed' || access === 'allowed-unverified';

export type StakingPoolNoticeKind = 'deposit-blocked' | 'withdraw-unverified' | 'withdraw-external';

export const useStakingPoolAccess = (pool: PoolInfo | undefined) => {
    const { data: verifiedPools, isError: isPoolsError, refetch } = useStakingPools();
    const { data: position } = useStakingPosition(pool?.address);

    const canDeposit = !!pool?.verified;
    const withdraw = pool
        ? stakingWithdrawAccess(pool, verifiedPools, isPoolsError)
        : ('loading' as const);

    let notice: StakingPoolNoticeKind | undefined;
    if (pool && position && withdraw === 'external') {
        notice = 'withdraw-external';
    } else if (pool && position && withdraw === 'allowed-unverified') {
        notice = 'withdraw-unverified';
    } else if (pool && !canDeposit) {
        notice = 'deposit-blocked';
    }

    return {
        canDeposit,
        withdraw,
        canWithdraw: isStakingWithdrawAllowed(withdraw),
        notice,
        retryPools: () => refetch()
    };
};

export const stakingPoolNoticeKey = (kind: StakingPoolNoticeKind) => {
    switch (kind) {
        case 'deposit-blocked':
            return 'staking_pool_unverified_deposit';
        case 'withdraw-unverified':
            return 'staking_pool_unverified_withdraw';
        case 'withdraw-external':
            return 'staking_pool_unverified_liquid';
    }
};
