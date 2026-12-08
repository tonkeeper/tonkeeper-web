import { FC } from 'react';

import {
    formatPerpsLeverage,
    formatPerpsPriceChange
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import { PerpsMarketSummary } from '@tonkeeper/core/dist/service/perps/perpsMarkets';

import { ChainChip } from '../../../../primitives';
import { diffColorClass } from '../multichain-utils';
import { TokenImage } from '../TokenImage';

/** One market of the wallet home's Perpetuals carousel: icon, ticker with max leverage, 24h change. */
export const HomePerpsMarketCard: FC<{ market: PerpsMarketSummary; onClick: () => void }> = ({
    market,
    onClick
}) => (
    <button
        type="button"
        onClick={onClick}
        className="shrink-0 cursor-pointer rounded-2xl bg-backgroundContent px-2 pb-1.5 pt-2 transition-colors duration-100 hover:bg-backgroundContentTint"
    >
        <span className="flex w-[83.5px] flex-col items-center gap-2 px-0.5 py-2">
            <TokenImage src={market.image} className="size-11 bg-backgroundContentTint" />
            <span className="flex w-full flex-col items-center gap-px">
                <span className="flex max-w-full items-center justify-center">
                    <span className="truncate text-body3 text-textPrimary">{market.symbol}</span>
                    {market.maxLeverage > 0 && (
                        <ChainChip
                            label={formatPerpsLeverage(market.maxLeverage)}
                            className="ml-1 shrink-0"
                        />
                    )}
                </span>
                {market.change24hPercent !== undefined && (
                    <span className={`text-body3 ${diffColorClass(market.change24hPercent)}`}>
                        {formatPerpsPriceChange(market.change24hPercent)}
                    </span>
                )}
            </span>
        </span>
    </button>
);
