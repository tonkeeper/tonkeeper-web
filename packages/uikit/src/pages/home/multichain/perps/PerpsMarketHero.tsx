import { FC, ReactNode } from 'react';
import BigNumber from 'bignumber.js';

import {
    formatPerpsPrice,
    formatPerpsPriceChange,
    formatPerpsUsd
} from '@tonkeeper/core/dist/service/perps/perpsFormat';
import {
    perpsChangeAmount,
    perpsChangePercent
} from '@tonkeeper/core/dist/service/perps/perpsMath';

import { cn } from '../../../../libs/css';
import { useSkeletonMask } from '../../../../primitives';
import { diffColorClass } from '../multichain-utils';
import { TokenImage } from '../TokenImage';

/** The live price with its 24h change, counted from the snapshot's baseline. */
export const perpsLivePriceChange = (args: {
    snapshotPrice?: string;
    snapshotChangePercent?: string;
    markPrice?: string;
}) => {
    const price = args.markPrice ?? args.snapshotPrice;
    if (price === undefined || !new BigNumber(price).gt(0)) return {};
    const changePercent =
        args.snapshotChangePercent === undefined
            ? undefined
            : perpsChangePercent({
                  livePrice: price,
                  snapshotPrice: args.snapshotPrice ?? price,
                  snapshotChangePercent: args.snapshotChangePercent
              });
    return {
        price,
        changePercent,
        changeAmount: changePercent && perpsChangeAmount(price, changePercent)
    };
};

export const formatPerpsSignedChange = (value: BigNumber) =>
    `${value.gt(0) ? '+' : value.lt(0) ? '−' : ''}${formatPerpsUsd(value.abs())}`;

/**
 * Icon, price and 24h change. `markPrice` is the live price; the snapshot's
 * price and 24h change pin the baseline it is compared with. While the chart
 * is scrubbed, `readout` takes the place of the price without changing the
 * block's height, so the chart under it stays where it is.
 */
export const PerpsMarketHero: FC<{
    image?: string;
    snapshotPrice?: string;
    snapshotChangePercent?: string;
    markPrice?: string;
    readout?: ReactNode;
}> = ({ image, snapshotPrice, snapshotChangePercent, markPrice, readout }) => {
    const mask = useSkeletonMask();
    const { price, changePercent, changeAmount } = perpsLivePriceChange({
        snapshotPrice,
        snapshotChangePercent,
        markPrice
    });

    return (
        <section className="flex flex-col gap-3 px-6 pb-1 pt-4">
            <TokenImage src={image} className="size-14 rounded-full bg-backgroundContent" />
            <div className="relative">
                {readout && <div className="absolute inset-x-0 bottom-0">{readout}</div>}
                <div className={cn('flex flex-col gap-1', Boolean(readout) && 'invisible')}>
                    <div {...mask({ w: 97, h: 32, r: 100 })} className="text-h2 text-textPrimary">
                        {price ? formatPerpsPrice(price) : '—'}
                    </div>
                    <div
                        {...mask({ w: 120, h: 16, r: 12 })}
                        className={cn(
                            'flex min-h-5 items-center gap-2 whitespace-nowrap text-body2',
                            diffColorClass(changePercent?.toString())
                        )}
                    >
                        {changePercent && (
                            <>
                                <span>{formatPerpsPriceChange(changePercent)}</span>
                                {changeAmount && (
                                    <span className="opacity-[0.48]">
                                        {formatPerpsSignedChange(changeAmount)}
                                    </span>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};
