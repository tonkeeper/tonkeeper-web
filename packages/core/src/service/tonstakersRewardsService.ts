import BigNumber from 'bignumber.js';

const TONSTAKERS_API = 'https://api.tonstakers.com';
const TON_DECIMALS = 9;
const ROUNDS_PER_MONTH = 40;
const DAY_SECONDS = 24 * 60 * 60;

export type TonstakersRewardsPeriod = 'all' | 'month' | 'half-year' | 'year';

const PERIOD_DAYS: Record<TonstakersRewardsPeriod, number | undefined> = {
    all: undefined,
    month: 30,
    'half-year': 182,
    year: 365
};

export const tonstakersPeriodStart = (
    period: TonstakersRewardsPeriod,
    nowSeconds: number
): number | undefined => {
    const days = PERIOD_DAYS[period];
    return days === undefined ? undefined : nowSeconds - days * DAY_SECONDS;
};

export interface TonstakersReward {
    id: string;
    timestampMs: number;
    amount: BigNumber;
    apyPercent: number | undefined;
}

export interface TonstakersRewardsPage {
    total: BigNumber | undefined;
    totalCount: number;
    fetchedCount: number;
    items: TonstakersReward[];
}

interface RewardsResponse {
    total_reward_ton?: number | null;
    pagination: { total: number };
    items: {
        ts: number;
        round_id?: number | null;
        reward_ton?: number | null;
        apy?: number | null;
    }[];
}

export interface TonstakersUpcomingRewardsResponse {
    wallet_tston: number;
    balance_tston: number;
    rate: number;
    items: { cycle_end: number; reward_ton: number; roi: number }[];
}

const fromNano = (nano: number) => new BigNumber(nano).shiftedBy(-TON_DECIMALS);

const getJson = async <T>(path: string, params: Record<string, string | number | boolean>) => {
    const url = new URL(path, TONSTAKERS_API);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    const response = await fetch(url.toString());
    if (!response.ok) {
        throw new Error(`Tonstakers ${path}: HTTP ${response.status}`);
    }
    return (await response.json()) as T;
};

export const fetchTonstakersRewards = async (options: {
    address: string;
    fromSeconds?: number;
    limit: number;
    offset: number;
    includeTotal: boolean;
}): Promise<TonstakersRewardsPage> => {
    const params: Record<string, string | number | boolean> = {
        address: options.address,
        kind: 'reward',
        limit: options.limit,
        offset: options.offset,
        total: options.includeTotal
    };
    if (options.fromSeconds !== undefined) {
        // `from` scopes the items and `from_total` the total; the period card needs both.
        params.from = options.fromSeconds;
        params.from_total = options.fromSeconds;
    }
    const response = await getJson<RewardsResponse>('/api/v1/tasks/rewards', params);

    const total = response.total_reward_ton ?? undefined;
    if ((total ?? 0) < 0 || response.items.some(item => (item.reward_ton ?? 0) < 0)) {
        throw new Error('Tonstakers rewards: negative amount');
    }

    return {
        total: total === undefined ? undefined : fromNano(total),
        totalCount: response.pagination.total,
        fetchedCount: response.items.length,
        items: response.items.flatMap(item =>
            item.reward_ton == null
                ? []
                : [
                      {
                          id: String(item.round_id ?? item.ts),
                          timestampMs: item.ts * 1000,
                          amount: fromNano(item.reward_ton),
                          apyPercent: item.apy == null ? undefined : item.apy * 100
                      }
                  ]
        )
    };
};

export interface TonstakersRewardsForecast {
    upcoming: { amount: BigNumber; roundEndSeconds: number } | undefined;
    current: { monthly: BigNumber; yearly: BigNumber } | undefined;
}

export const fetchTonstakersUpcomingRewards = (address: string) =>
    getJson<TonstakersUpcomingRewardsResponse>('/api/v1/tasks/upcoming-rewards', { address });

const positiveNano = (value: number): BigNumber | undefined => {
    if (!Number.isFinite(value)) return undefined;
    const rounded = Math.round(value);
    return rounded > 0 ? fromNano(rounded) : undefined;
};

/**
 * Upcoming reward of the wallet's own tsTON and the Monthly / Yearly estimate
 * for its whole position (wallet + DeFi). The formulas match the native apps,
 * so the three platforms show the same numbers for one wallet.
 */
export const tonstakersRewardsForecast = (
    response: TonstakersUpcomingRewardsResponse,
    poolApyPercent: number,
    nowSeconds: number
): TonstakersRewardsForecast => {
    if (
        response.wallet_tston < 0 ||
        response.wallet_tston > response.balance_tston ||
        response.items.some(round => round.reward_ton < 0)
    ) {
        throw new Error('Tonstakers upcoming rewards: inconsistent balances');
    }

    const paying = response.items.filter(round => round.reward_ton > 0);
    const byEnd = [...paying].sort((a, b) => a.cycle_end - b.cycle_end);
    const round = byEnd.find(r => r.cycle_end > nowSeconds) ?? byEnd[byEnd.length - 1];
    if (!round) {
        return { upcoming: undefined, current: undefined };
    }

    let upcoming: TonstakersRewardsForecast['upcoming'];
    if (response.balance_tston > 0) {
        const nano = new BigNumber(round.reward_ton)
            .multipliedBy(response.wallet_tston)
            .dividedToIntegerBy(response.balance_tston);
        if (nano.gt(0)) {
            upcoming = { amount: nano.shiftedBy(-TON_DECIMALS), roundEndSeconds: round.cycle_end };
        }
    }

    const positionNano = response.balance_tston * response.rate;
    const monthly = positiveNano(positionNano * (Math.pow(1 + round.roi, ROUNDS_PER_MONTH) - 1));
    const yearly = positiveNano((positionNano * poolApyPercent) / 100);

    return {
        upcoming,
        current: monthly && yearly ? { monthly, yearly } : undefined
    };
};
