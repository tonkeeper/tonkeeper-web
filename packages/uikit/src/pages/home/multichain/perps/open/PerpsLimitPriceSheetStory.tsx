import { FC, useState } from 'react';
import BigNumber from 'bignumber.js';

import { PerpsLimitPriceSheet } from './PerpsLimitPriceSheet';

/** The limit price sheet over a fixed market; the price it applied is on the wrapper. */
export const PerpsLimitPriceSheetStory: FC<{
    side?: 'long' | 'short';
    limitPrice?: string;
    /** A stop loss the order already holds. */
    stopLoss?: string;
    /** Edits a resting order: a passed leg is removed and the order type is fixed. */
    resting?: boolean;
}> = ({ side = 'long', limitPrice, stopLoss, resting }) => {
    const [applied, setApplied] = useState('');
    return (
        <div data-testid="limit-price-story" data-applied={applied}>
            <PerpsLimitPriceSheet
                isOpen
                onClose={() => setApplied('closed')}
                side={side}
                referencePrice={new BigNumber('66141.7')}
                priceDecimals={1}
                limitPrice={limitPrice ? new BigNumber(limitPrice) : undefined}
                autoClose={stopLoss ? { stopLossPrice: new BigNumber(stopLoss) } : undefined}
                passedAutoClose={resting ? 'isRemoved' : 'blocks'}
                onChangeOrderType={resting ? undefined : () => setApplied('order-type')}
                onApply={price => setApplied(price.toFixed())}
            />
        </div>
    );
};
