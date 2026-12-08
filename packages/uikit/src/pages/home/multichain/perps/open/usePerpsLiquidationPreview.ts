import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';

import { formatPerpsPrice } from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PERPS_TRADING_CONFIG } from '@tonkeeper/core/dist/service/perps/trading/perpsTradingPlans';

import { useDebouncedValue } from '../../../../../hooks/useDebouncedValue';
import { QueryKey } from '../../../../../libs/queryKey';
import { usePerpsTrading } from '../../../../../state/perps/usePerpsTrading';

const LEVERAGE_SETTLE_MS = 300;

interface PerpsLiquidationArgs {
    enabled: boolean;
    marketId: number;
    side: 'long' | 'short';
    margin: BigNumber;
    minimumMargin: (leverage: number) => BigNumber;
    leverage: number;
    limitPrice?: BigNumber;
}

/**
 * The liquidation price of the order being sized, from the planner. A margin
 * below the market's minimum is planned at the minimum: an isolated
 * position's liquidation price does not depend on its size. Unset while it is
 * priced; `null` when there is none, as when the planner refuses the order.
 */
export const usePerpsLiquidationPrice = (args: PerpsLiquidationArgs): number | null | undefined => {
    const { service, walletId } = usePerpsTrading();
    const leverage = useDebouncedValue(args.leverage, LEVERAGE_SETTLE_MS);
    const margin = BigNumber.max(args.margin, args.minimumMargin(leverage));

    const { data, isError } = useQuery(
        [
            QueryKey.perpsOpenPreview,
            'liquidation',
            walletId,
            args.marketId,
            args.side,
            margin.toFixed(),
            leverage,
            args.limitPrice?.toFixed()
        ],
        () =>
            service!.previewOpen({
                marketId: args.marketId,
                side: args.side,
                marginUsd: margin.toFixed(),
                leverage,
                maxSlippage: PERPS_TRADING_CONFIG.maxSlippage,
                limitPrice: args.limitPrice?.toNumber()
            }),
        {
            enabled: args.enabled && service !== undefined,
            retry: false,
            staleTime: 10_000,
            refetchOnWindowFocus: false
        }
    );

    if (leverage !== args.leverage) return undefined;
    if (isError) return null;
    if (!data) return undefined;
    return data.liquidationPrice ?? null;
};

/** The liquidation price at the leverage on the ruler, as the leverage sheet shows it. */
export const usePerpsLiquidationPreview = (
    args: PerpsLiquidationArgs
): string | null | undefined => {
    const price = usePerpsLiquidationPrice(args);
    return price === undefined || price === null ? price : formatPerpsPrice(price);
};
