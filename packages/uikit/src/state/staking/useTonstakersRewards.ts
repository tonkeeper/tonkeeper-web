import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Network } from '@tonkeeper/core/dist/entries/network';
import { PoolImplementationType, PoolInfo } from '@tonkeeper/core/dist/tonApiV2';
import {
    fetchTonstakersRewards,
    fetchTonstakersUpcomingRewards,
    TonstakersRewardsForecast,
    TonstakersRewardsPage,
    TonstakersRewardsPeriod,
    tonstakersPeriodStart,
    tonstakersRewardsForecast
} from '@tonkeeper/core/dist/service/tonstakersRewardsService';
import BigNumber from 'bignumber.js';
import { CryptoCurrency } from '@tonkeeper/core/dist/entries/crypto';
import { QueryKey } from '../../libs/queryKey';
import { useAppContext } from '../../hooks/appContext';
import { formatFiatCurrency } from '../../hooks/balance';
import { useRate } from '../rates';
import { useActiveTonNetwork, useActiveWallet } from '../wallet';

export const TONSTAKERS_REWARDS_PREVIEW_COUNT = 3;
const HISTORY_PAGE_SIZE = 50;
const STALE_TIME = 60_000;

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Only Tonstakers serves rewards data, and only for mainnet. */
export const useHasTonstakersRewards = (pool: PoolInfo | undefined): boolean => {
    const network = useActiveTonNetwork();
    return pool?.implementation === PoolImplementationType.LiquidTf && network === Network.MAINNET;
};

export const useTonstakersRewardsPreview = (pool: PoolInfo | undefined) => {
    const wallet = useActiveWallet();
    const enabled = useHasTonstakersRewards(pool);
    return useQuery<TonstakersRewardsPage, Error>(
        [wallet.rawAddress, QueryKey.staking, 'tonstakers-rewards-preview'],
        () =>
            fetchTonstakersRewards({
                address: wallet.rawAddress,
                limit: TONSTAKERS_REWARDS_PREVIEW_COUNT,
                offset: 0,
                includeTotal: true
            }),
        { enabled, staleTime: STALE_TIME }
    );
};

export const useTonstakersRewardsForecast = (pool: PoolInfo | undefined) => {
    const wallet = useActiveWallet();
    const enabled = useHasTonstakersRewards(pool);
    const apy = pool?.apy ?? 0;
    return useQuery<TonstakersRewardsForecast, Error>(
        [wallet.rawAddress, QueryKey.staking, 'tonstakers-upcoming-rewards', apy],
        async () =>
            tonstakersRewardsForecast(
                await fetchTonstakersUpcomingRewards(wallet.rawAddress),
                apy,
                nowSeconds()
            ),
        { enabled, staleTime: STALE_TIME }
    );
};

interface HistoryPageParam {
    offset: number;
    fromSeconds: number | undefined;
}

/**
 * Paged rewards for one period. The period start is fixed by the first page
 * and carried in the page param, so later pages page through the same window
 * the total was counted over.
 */
export const useTonstakersRewardsHistory = (period: TonstakersRewardsPeriod) => {
    const wallet = useActiveWallet();
    return useInfiniteQuery<TonstakersRewardsPage & HistoryPageParam, Error>(
        [wallet.rawAddress, QueryKey.staking, 'tonstakers-rewards-history', period],
        async ({ pageParam }: { pageParam?: HistoryPageParam }) => {
            const param = pageParam ?? {
                offset: 0,
                fromSeconds: tonstakersPeriodStart(period, nowSeconds())
            };
            const page = await fetchTonstakersRewards({
                address: wallet.rawAddress,
                fromSeconds: param.fromSeconds,
                limit: HISTORY_PAGE_SIZE,
                offset: param.offset,
                includeTotal: param.offset === 0
            });
            return { ...page, ...param };
        },
        {
            getNextPageParam: (last): HistoryPageParam | undefined => {
                const next = last.offset + last.fetchedCount;
                return last.fetchedCount > 0 && next < last.totalCount
                    ? { offset: next, fromSeconds: last.fromSeconds }
                    : undefined;
            },
            staleTime: STALE_TIME
        }
    );
};

/** Seconds left until `endSeconds`, refreshed every 30 s. */
export const useSecondsUntil = (endSeconds: number | undefined): number | undefined => {
    const [now, setNow] = useState(nowSeconds);
    useEffect(() => {
        if (endSeconds === undefined) return;
        const id = setInterval(() => setNow(nowSeconds()), 30_000);
        return () => clearInterval(id);
    }, [endSeconds]);
    return endSeconds === undefined ? undefined : Math.max(0, endSeconds - now);
};

export const useTonFiat = () => {
    const { fiat } = useAppContext();
    const { data: rate } = useRate(CryptoCurrency.TON);
    return (amount: BigNumber): string | undefined =>
        rate?.prices === undefined
            ? undefined
            : formatFiatCurrency(fiat, amount.multipliedBy(rate.prices));
};
