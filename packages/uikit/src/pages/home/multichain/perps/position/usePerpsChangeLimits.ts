import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { minAdjustMarginUsd } from '@tonkeeper/core/dist/service/perps/trading/perpsPlannerRules';
import { PerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingError';
import { toPerpsTradingError } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingErrorMapper';

import { QueryKey } from '../../../../../libs/queryKey';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';

const LIMITS_REFRESH_MS = 10_000;

interface ChangeRange {
    max?: number;
    min: number;
}

type LimitsByDirection = Record<'add' | 'reduce', ChangeRange> & {
    /** A position resize only: the margin the venue holds on the position. */
    allocatedMarginUsd?: number;
};

/**
 * The amount range the venue allows for resizing a position or moving its
 * margin, as the planner bounds it: `max` caps what the wallet holds, `min`
 * is the smallest change it takes. While the limits load, or when the planner
 * cannot price them, only the venue's fixed margin minimum holds.
 */
export const usePerpsChangeLimits = (args: {
    kind: 'size' | 'margin';
    direction: 'add' | 'reduce' | undefined;
    marketId: number;
    /** What the wallet or the position holds for this direction. */
    available: BigNumber | undefined;
}): {
    available: BigNumber | undefined;
    minimum: BigNumber;
    /** The margin the venue holds on the position; unset until a resize's limits are read. */
    allocatedMargin: BigNumber | undefined;
    /** Why the venue limits are unknown; unset while they load or once they are read. */
    error: PerpsTradingError | undefined;
} => {
    const { service, walletId } = usePerpsTrading();
    const { data, error } = useQuery<LimitsByDirection, PerpsTradingError>(
        [QueryKey.perpsClosePreview, walletId, 'limits', args.kind, args.marketId],
        async () => {
            try {
                if (args.kind === 'size') {
                    const limits = await service!.sizeChangeLimits(args.marketId);
                    return {
                        add: { max: limits.maxAddUsd, min: 0 },
                        reduce: { max: limits.maxReduceUsd, min: limits.minReduceUsd ?? 0 },
                        allocatedMarginUsd: limits.allocatedMarginUsd
                    };
                }
                const limits = await service!.marginChangeLimits(args.marketId);
                return {
                    add: { max: limits.maxAddUsd, min: limits.minUsd },
                    reduce: { max: limits.maxReduceUsd, min: limits.minUsd }
                };
            } catch (e) {
                throw await toPerpsTradingError(e);
            }
        },
        {
            enabled: service !== undefined && args.direction !== undefined,
            retry: false,
            refetchInterval: LIMITS_REFRESH_MS,
            refetchOnWindowFocus: false
        }
    );

    const range = args.direction && data?.[args.direction];
    const max = range?.max === undefined ? undefined : new BigNumber(range.max);
    // The venue's smallest margin move holds even while the limits are unknown:
    // a smaller amount would only be refused at Review.
    const floor = args.kind === 'margin' ? new BigNumber(minAdjustMarginUsd) : new BigNumber(0);
    // What a reduce may take back is the venue's to say: the margin held is not it.
    const venueOnly = args.kind === 'margin' && args.direction === 'reduce';
    return {
        available:
            max === undefined || args.available === undefined
                ? venueOnly
                    ? undefined
                    : args.available
                : BigNumber.min(args.available, max),
        minimum: BigNumber.max(floor, range?.min ?? 0),
        allocatedMargin:
            data?.allocatedMarginUsd === undefined
                ? undefined
                : new BigNumber(data.allocatedMarginUsd),
        error: data === undefined && error ? error : undefined
    };
};
